import { ChatApi, ChatZod } from '@smartspace/api-client';
import type { z } from 'zod';

import { fetchAuthed } from '@/platform/api/fetchAuthed';
import { parseOrThrow } from '@/platform/validation';

import { parseSseStream } from '@/shared/utils/sseStream';

import { FileInfo } from '@smartspace/chat-ui';
import {
  mapMessageDtoToModel,
  mapMessageErrorDtoToModel,
  mapMessagesDtoToModels,
  mapMessageValuesDtoToModels,
  type MessageError,
  Message,
  MessageContentItem,
  MessageValue,
} from '@smartspace/chat-ui';

const {
  messageThreadsThreadMessagesIdMessagesResponse: messagesResponseSchema,
} = ChatZod;
const chatApi = ChatApi.getSmartSpaceChatAPI();

/**
 * Backend sends null createdByUserId on system-generated values; Zod schema
 * requires string. Exported for the spec-conformance suite.
 */
export function coerceMessageValueDto(v: Record<string, unknown>): void {
  if (v.createdByUserId == null) v.createdByUserId = '';
  if (v.channels == null) v.channels = {};
}

/** Exported for the spec-conformance suite. */
export function coerceMessageDto(raw: Record<string, unknown>): void {
  if (raw.createdByUserId == null) raw.createdByUserId = '';
  if (Array.isArray(raw.values)) {
    for (const v of raw.values as Record<string, unknown>[]) {
      coerceMessageValueDto(v);
    }
  }
}

/**
 * The generated api-client schema doesn't know the machine-readable error
 * category (`errorCode`, e.g. "llm.rate_limit") yet, so zod strips it at
 * parse time. Pull it off the raw payload (either spelling — the field
 * originates in the Python ai-api) so the UI can map codes to friendly text
 * without waiting on an api-client regeneration.
 */
export function rawErrorCode(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const value = record['errorCode'] ?? record['error_code'];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Copy machine-readable error codes from a raw message payload back onto the
 * zod-parsed message DTO (index-aligned — zod preserves array order).
 */
export function preserveErrorCodes<
  T extends { errors?: unknown[] | null | undefined }
>(raw: unknown, parsed: T): T {
  const rawErrors =
    raw && typeof raw === 'object'
      ? (raw as Record<string, unknown>)['errors']
      : undefined;
  if (!Array.isArray(rawErrors) || !parsed.errors?.length) return parsed;
  parsed.errors.forEach((err, i) => {
    const code = rawErrorCode(rawErrors[i]);
    if (
      code &&
      err &&
      typeof err === 'object' &&
      (err as { errorCode?: unknown }).errorCode == null
    ) {
      (err as { errorCode?: string }).errorCode = code;
    }
  });
  return parsed;
}

// Fetch all messages in a given message thread
export async function fetchMessages(
  threadId: string,
  opts?: { take?: number; skip?: number }
): Promise<Message[]> {
  const response = await chatApi.messageThreadsThreadMessagesIdMessages(
    threadId,
    opts
  );
  const parsed = parseOrThrow(
    messagesResponseSchema,
    response.data,
    `GET /messageThreads/${threadId}/messages`
  );
  const rawData = (response.data as { data?: unknown[] } | null)?.data;
  parsed.data.forEach((m, i) => preserveErrorCodes(rawData?.[i], m));
  return mapMessagesDtoToModels(parsed.data);
}

// Send structured input (e.g. form values) to a specific message. The server
// streams an `IAsyncEnumerable<Message>` of intermediate states and a final
// state — we read the stream to completion and return the last successfully
// parsed Message. Used by sandbox / iterative-input flows; the standard chat
// send path uses `postMessage` + the thread SSE instead.
export async function addInputToMessage({
  messageId,
  name,
  value,
  channels,
  onStarted,
}: {
  messageId: string;
  name: string;
  value: unknown;
  channels: Record<string, number> | null;
  onStarted?: () => void;
}): Promise<Message> {
  return postAndReadLastMessage(
    `/messages/${messageId}/values`,
    { name, value, channels },
    onStarted
  );
}

// Answer a waiting `_request` output by its value id. The server works out the
// input's name and channels from the stored request, checks the caller is the
// message's sender, and streams as `/values` does. The first frame means the
// answer is stored and the turn is running.
export async function answerMessageRequest({
  messageId,
  valueId,
  value,
  onStarted,
}: {
  messageId: string;
  valueId: string;
  value: unknown;
  onStarted?: () => void;
}): Promise<Message> {
  return postAndReadLastMessage(
    `/messages/${messageId}/values/${valueId}/answer`,
    { value },
    onStarted
  );
}

async function postAndReadLastMessage(
  path: string,
  body: unknown,
  onFirstMessage?: () => void
): Promise<Message> {
  const response = await fetchAuthed(path, {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`POST ${path} failed with status ${response.status}`);
  }
  if (!response.body) {
    throw new Error(`POST ${path} returned no body`);
  }

  const messageDtoSchema = messagesResponseSchema.shape.data.element;
  let last: Message | null = null;
  for await (const frame of parseSseStream(response.body)) {
    if (!frame.data) continue;
    try {
      const parsed = JSON.parse(frame.data) as Record<string, unknown>;
      coerceMessageDto(parsed);
      const message = mapMessageDtoToModel(
        preserveErrorCodes(parsed, messageDtoSchema.parse(parsed))
      );
      if (!last) onFirstMessage?.();
      last = message;
    } catch {
      // Ignore malformed/partial frames; the next frame will bring fresh state.
    }
  }

  if (!last) {
    throw new Error('No valid message received from stream');
  }
  return last;
}

// Post a new user message to a thread (supports content + files + variables).
// Returns a single JSON Message synchronously — the row created server-side
// with inputs populated and id assigned. The flow continues running in the
// background; output deltas arrive on the thread SSE keyed by the returned id.
// Callers should reconcile their optimistic temp-id entry with this Message.
//
// Hits `POST /Messages/start` so the call resolves the moment the flow has
// been queued, instead of `POST /Messages` which (with default `Accept: json`)
// blocks until the AI flow completes — that blocking variant produced an
// end-of-flow flicker because the mutation's authoritative cache write landed
// at the same moment the SSE terminal frame did. Uses raw `fetch` because the
// installed SDK doesn't expose the `/start` endpoint yet.
export async function postMessage({
  workSpaceId,
  threadId,
  contentList,
  files,
  variables,
}: {
  workSpaceId: string;
  threadId: string;
  contentList?: MessageContentItem[];
  files?: FileInfo[];
  variables?: Record<string, unknown>;
}): Promise<Message> {
  const inputs: Array<{ name: string; value: unknown }> = [];

  if (contentList?.length) {
    inputs.push({
      name: 'prompt',
      value: contentList,
    });
  }

  if (files?.length) {
    inputs.push({
      name: 'files',
      value: files.map((file) => ({
        id: file.id,
        name: file.name,
        _type: 'File',
      })),
    });
  }

  const response = await fetchAuthed(`/Messages/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      inputs,
      messageThreadId: threadId,
      workSpaceId,
      variables,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `POST /Messages/start failed with status ${response.status}`
    );
  }

  // Wrap JSON parse so a non-JSON 200 body (e.g. an HTML error page from a
  // proxy or sidecar) surfaces as a clear error instead of an opaque
  // `SyntaxError: Unexpected token < in JSON`.
  let raw: Record<string, unknown> | null;
  try {
    raw = (await response.json()) as Record<string, unknown> | null;
  } catch (err) {
    throw new Error(
      `POST /Messages/start returned a non-JSON body: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
  if (!raw) throw new Error('POST /Messages/start returned no body');
  coerceMessageDto(raw);
  return mapMessageDtoToModel(
    preserveErrorCodes(
      raw,
      messagesResponseSchema.shape.data.element.parse(raw)
    )
  );
}

/**
 * A streaming delta for an existing message. `outputs` is a cumulative
 * snapshot keyed by `(name, type)` — when an output streams from "He" → "Hel"
 * → "Hello" we receive three deltas each carrying the full text-so-far, so
 * the caller replaces by key rather than appending. Errors aren't documented
 * as cumulative.
 */
export type MessageDelta = {
  outputs: MessageValue[];
  errors: MessageError[];
};

export type ThreadStreamHandlers = {
  /** First frame: authoritative snapshot of the thread's messages. */
  onSnapshot: (messages: Message[]) => void;
  /**
   * Full-message frame. Fires when a brand-new message is added to the thread
   * (inputs populated, outputs empty). Subsequent updates to that same
   * message arrive via `onDelta`.
   */
  onMessage: (messageId: string, message: Message, terminal: boolean) => void;
  /**
   * Cumulative update for an existing message. `outputs` is keyed by
   * (name, type) — replace, do not append.
   */
  onDelta?: (messageId: string, delta: MessageDelta, terminal: boolean) => void;
  /**
   * Authoritative thread summary attached to the initial snapshot frame (so
   * late joiners see the current `isFlowRunning`) and to terminal frames
   * (so the client learns flow-complete even if SignalR flakes). Not present
   * on intermediate chunk frames.
   */
  /**
   * `terminal` distinguishes the authoritative end-of-run summary from the
   * snapshot frame's, which the server reads at request entry — before the
   * tail subscribes — and which can therefore report a run finished that is
   * still going.
   */
  onThread?: (thread: ThreadStreamSummary, terminal: boolean) => void;
};

const threadStreamFrameSchema =
  ChatZod.messageThreadsStreamThreadMessagesIdMessagesStreamResponse;

export type ThreadStreamSummary = NonNullable<
  z.infer<typeof threadStreamFrameSchema>['thread']
>;

type RawThreadStreamFrame = {
  snapshot?: Record<string, unknown>[];
  message?: Record<string, unknown> | null;
  delta?: { outputs?: Record<string, unknown>[]; errors?: unknown[] } | null;
  thread?: unknown;
};

/**
 * The null-tolerance the per-message reads apply, over every message in a
 * frame. Also drops a null message, delta or thread: a server from before the
 * frame was documented sends those as null, which the schema (an object, or
 * absent) would otherwise reject, dropping the terminal frame that ends a run.
 */
function coerceThreadStreamFrame(raw: RawThreadStreamFrame): void {
  if (raw.message === null) delete raw.message;
  if (raw.delta === null) delete raw.delta;
  if (raw.thread === null) delete raw.thread;
  raw.snapshot?.forEach(coerceMessageDto);
  if (raw.message) coerceMessageDto(raw.message);
  raw.delta?.outputs?.forEach(coerceMessageValueDto);
}

export type StreamThreadMessagesResult =
  | { status: 'completed' }
  | { status: 'not-found' }
  // 403 only. Split out from the generic throw because no amount of reopening
  // wins back access the server has refused. 401 is NOT here: an expired token
  // is recovered by the next attempt.
  | { status: 'forbidden'; httpStatus: number };

/**
 * Tails the GET `/MessageThreads/{threadId}/messages/stream` SSE endpoint.
 * Every viewer of a thread (initiator + other tabs + late joiners) subscribes
 * here. The first frame is a full snapshot; subsequent frames carry full-
 * message frames (chunk #0 for a brand-new message) or cumulative deltas
 * (chunks #1+, keyed by name+type). On reconnect we just reopen — the next
 * snapshot frame brings authoritative state, no cursor handshake needed.
 * Returns `not-found` when the server responds 404 (thread does not exist).
 */
export async function streamThreadMessages({
  threadId,
  signal,
  onSnapshot,
  onMessage,
  onDelta,
  onThread,
}: {
  threadId: string;
  signal: AbortSignal;
} & ThreadStreamHandlers): Promise<StreamThreadMessagesResult> {
  const response = await fetchAuthed(
    `/MessageThreads/${threadId}/messages/stream`,
    {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
      },
      signal,
    }
  );

  if (response.status === 404) return { status: 'not-found' };
  // 401 deliberately falls through to the throw below so the loop retries and
  // the next attempt mints a fresh token — an access token expiring during a
  // long run is routine, and stopping there would strand the caller on the
  // spinner this whole change exists to clear.
  if (response.status === 403) {
    return { status: 'forbidden', httpStatus: response.status };
  }
  if (!response.ok) {
    throw new Error(`Stream open failed with status ${response.status}`);
  }
  if (!response.body) {
    throw new Error('Stream response missing body');
  }

  for await (const frame of parseSseStream(response.body, signal)) {
    if (!frame.data) continue;
    try {
      const raw = JSON.parse(frame.data) as RawThreadStreamFrame;
      coerceThreadStreamFrame(raw);
      // Generated from the server's ThreadStreamFrame. A frame it rejects is
      // dropped like a malformed one; the next frame brings fresh state.
      const parsed = threadStreamFrameSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn(
          'Dropped a thread stream frame that does not match the API schema',
          parsed.error.issues
        );
        continue;
      }
      const envelope = parsed.data;
      const terminal = envelope.terminal;

      // `thread` is attached to initial snapshot + terminal frames. Surface
      // it first so the cache flips `isFlowRunning` before we apply the
      // message payload that came with the same frame.
      if (envelope.thread && onThread) {
        onThread(envelope.thread, terminal);
      }

      if (envelope.snapshot) {
        onSnapshot(
          envelope.snapshot.map((message, i) =>
            mapMessageDtoToModel(preserveErrorCodes(raw.snapshot?.[i], message))
          )
        );
        continue;
      }

      // Chunk #0 for a new message — full Message payload.
      if (envelope.messageId && envelope.message) {
        const message = mapMessageDtoToModel(
          preserveErrorCodes(raw.message, envelope.message)
        );
        onMessage(envelope.messageId, message, terminal);
        continue;
      }

      // Chunks #1+ for an existing message — cumulative deltas.
      if (envelope.delta) {
        const targetId = envelope.delta.messageId ?? envelope.messageId;
        if (!targetId || !onDelta) continue;
        const outputs = mapMessageValuesDtoToModels(envelope.delta.outputs);
        const errors = (envelope.delta.errors ?? []).map((error, i) =>
          mapMessageErrorDtoToModel({
            ...error,
            errorCode: rawErrorCode(raw.delta?.errors?.[i]),
          })
        );
        onDelta(targetId, { outputs, errors }, terminal);
      }
    } catch {
      // Ignore malformed/partial frames — server will send another envelope.
    }
  }

  return { status: 'completed' };
}
