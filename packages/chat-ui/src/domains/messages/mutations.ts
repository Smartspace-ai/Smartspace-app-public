import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  useChatContext,
  useChatIdentity,
  useChatService,
} from '@/platform/chat';

import { FileInfo } from '@/domains/files';
import {
  type MessageThread,
  setThreadOptimisticRunning,
  setThreadRunningInLists,
  threadsKeys,
} from '@/domains/threads';

import { randomUUID } from '@/shared/utils/randomUUID';

import { MessageValueType } from './enums';
import { Message, MessageContentItem } from './model';
import { messagesKeys } from './queryKeys';

/**
 * Reconcile an optimistic placeholder with a server-confirmed message.
 *
 * Drops every entry flagged `optimistic: true` from `old`, then merges
 * `incoming` into the remaining list:
 *
 * - **No match by id** → append.
 * - **Match exists** → behaviour controlled by `onDuplicate`:
 *   - `keep-existing` (default): leave the existing entry untouched. Used by
 *     `useSendMessage` so a richer SSE-delivered version isn't overwritten
 *     by the sparse `POST /Messages/start` response.
 *   - `replace`: overwrite the existing entry with `incoming`. Used by
 *     `useAddInputToMessage`, where the mutation response carries the
 *     latest server state we want to commit.
 */
function reconcileWithMessage(
  old: Message[],
  incoming: Message,
  onDuplicate: 'keep-existing' | 'replace' = 'keep-existing'
): Message[] {
  const stable = old.filter((m) => !m.optimistic);
  const idx = stable.findIndex((m) => m.id === incoming.id);
  if (idx === -1) return [...stable, incoming];
  if (onDuplicate === 'keep-existing') return stable;
  const copy = stable.slice();
  copy[idx] = incoming;
  return copy;
}

type SendArgs = {
  workspaceId: string;
  threadId: string;
  contentList?: MessageContentItem[];
  files?: FileInfo[];
  variables?: Record<string, unknown>;
};

export function useSendMessage() {
  const qc = useQueryClient();
  const { userId, displayName: userName } = useChatIdentity();
  const service = useChatService();

  return useMutation<void, Error, SendArgs>({
    mutationFn: async ({
      workspaceId,
      threadId,
      contentList,
      files,
      variables,
    }) => {
      if (!threadId) throw new Error('Thread ID is required');
      if (!workspaceId) throw new Error('Workspace ID is required');

      // Optimistic message
      const optimistic: Message = {
        id: `temp-${randomUUID()}`,
        values: [
          {
            id: `temp-${randomUUID()}-prompt`,
            type: MessageValueType.INPUT,
            name: 'prompt',
            value: contentList,
            channels: {},
            createdAt: new Date(),
            createdBy: userName || 'You',
            createdByUserId: userId ?? undefined,
          },
          ...(files?.length
            ? [
                {
                  id: `temp-${randomUUID()}-files`,
                  type: MessageValueType.INPUT,
                  name: 'files',
                  value: files,
                  channels: {},
                  createdAt: new Date(),
                  createdBy: userName || 'You',
                  createdByUserId: userId ?? undefined,
                },
              ]
            : []),
          ...(variables && Object.keys(variables).length
            ? [
                {
                  id: `temp-${randomUUID()}-vars`,
                  type: MessageValueType.INPUT,
                  name: 'variables',
                  value: variables,
                  channels: {},
                  createdAt: new Date(),
                  createdBy: userName || 'You',
                  createdByUserId: userId ?? undefined,
                },
              ]
            : []),
        ],
        createdAt: new Date(),
        createdBy: userName || 'You',
        createdByUserId: userId ?? undefined,
        optimistic: true,
      };

      // add optimistic into cache
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) => [
        ...old,
        optimistic,
      ]);

      // Light up every running indicator (composer spinner, message-list
      // typing dots, sidebar dot) on the same render. The optimistic flag
      // lives in its own cache cell, so the SSE gate — which reads server-
      // confirmed `isFlowRunning` from the detail cache — stays untouched
      // and we don't open the stream before the backend has actually
      // started the flow. The list-cache patch keeps cross-tab SignalR
      // semantics consistent for sidebars that aren't reading the unified
      // selector.
      setThreadOptimisticRunning(qc, threadId, true);
      setThreadRunningInLists(qc, workspaceId, threadId, true);

      // cancel in-flight refetches for this list so they don't race the optimistic insert
      await qc.cancelQueries({ queryKey: messagesKeys.list(threadId) });

      let realMessage: Message;
      try {
        realMessage = await service.sendMessage({
          workspaceId,
          threadId,
          contentList,
          files,
          variables,
        });
      } catch (err) {
        // rollback: remove optimistics, undo the running flags
        qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
          old.filter((x) => !x.optimistic)
        );
        setThreadOptimisticRunning(qc, threadId, false);
        setThreadRunningInLists(qc, workspaceId, threadId, false);
        toast.error('There was an error posting your message');
        throw err;
      }

      // Reconcile the optimistic placeholder with the server's realMessage
      // in place. We previously replaced the cache with `[realMessage]` and
      // relied on the SSE snapshot to restore history, but with the (now
      // in use) `/Messages/start` endpoint the POST resolves in ~50ms
      // while the SSE snapshot can take a few hundred ms longer; the gap
      // was producing a visible "all old messages flicker" the moment the
      // user hit send. `reconcileWithMessage`'s default `keep-existing`
      // duplicate strategy ensures that if the SSE happened to deliver
      // realMessage first (carrying richer in-progress state) we don't
      // overwrite it with the sparse POST response.
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        reconcileWithMessage(old, realMessage)
      );

      // POST returned successfully — the server has accepted the message
      // and the flow is now running. Mirror that in the detail cache so:
      //   1. The composer doesn't briefly drop its "running" indicator
      //      between mutation resolution and the SignalR receiveThreadUpdate
      //      broadcast (which can lag by a few hundred ms).
      //   2. The thread SSE gate (which reads this value) opens immediately
      //      instead of waiting for SignalR to flip it.
      // SignalR / SSE thread frames will overwrite this with the authoritative
      // value as they arrive.
      qc.setQueryData<MessageThread>(
        threadsKeys.detail(workspaceId, threadId),
        (old) => (old ? { ...old, isFlowRunning: true } : old)
      );

      // Detail cache now holds the server-confirmed truth — drop the
      // optimistic flag so the unified selector relies purely on
      // `isFlowRunning` from here. SSE/SignalR terminal frames will flip
      // it false to stop every indicator together.
      setThreadOptimisticRunning(qc, threadId, false);

      // Reconcile thread list ordering / last-message preview and thread detail
      // (isFlowRunning). Message content continues to arrive via the thread SSE.
      qc.invalidateQueries({
        predicate: (query) => {
          const k = query.queryKey as unknown[];
          return (
            k[0] === 'threads' &&
            k[1] === 'list' &&
            (k[2] as { workspaceId?: string })?.workspaceId === workspaceId
          );
        },
      });
      qc.invalidateQueries({
        queryKey: threadsKeys.detail(workspaceId, threadId),
      });
    },
    retry: false,
  });
}

type AddInputArgs = {
  workspaceId?: string; // only needed if you invalidate thread lists
  threadId: string;
  messageId: string;
  name: string;
  value: unknown;
  channels: Record<string, number> | null;
};

export function useAddInputToMessage() {
  const qc = useQueryClient();
  const { workspaceId } = useChatContext();
  const { userId, displayName: userName } = useChatIdentity();
  const service = useChatService();

  const addInputToMessageMutation = useMutation<
    Message | null,
    Error,
    AddInputArgs,
    { inputId: string }
  >({
    onMutate: async ({ threadId, messageId, name, value, channels }) => {
      // Cancel in-flight refetches so they don't overwrite the optimistic patch.
      await qc.cancelQueries({ queryKey: messagesKeys.list(threadId) });

      const inputId = `temp-${randomUUID()}-add`;

      // Apply optimistic patch.
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        old.map((m) =>
          m.id === messageId
            ? {
                ...m,
                values: [
                  ...(m.values ?? []),
                  {
                    id: inputId,
                    type: MessageValueType.INPUT,
                    name,
                    value,
                    channels: channels ?? {},
                    createdAt: new Date(),
                    createdBy: userName || 'You',
                    createdByUserId: userId ?? undefined,
                  },
                ],
              }
            : m
        )
      );

      // Show the turn as running until the server confirms it, below.
      setThreadOptimisticRunning(qc, threadId, true);

      return { inputId };
    },
    mutationFn: async ({ threadId, messageId, name, value, channels }) => {
      if (!threadId) throw new Error('Thread ID is required');

      let started = false;
      try {
        return await service.addInputToMessage({
          messageId,
          name,
          value,
          channels,
          // The server sends no thread update when an answered turn starts,
          // only when it ends. Writing it here opens the thread's live stream.
          onStarted: () => {
            started = true;
            qc.setQueryData<MessageThread>(
              threadsKeys.detail(workspaceId, threadId),
              (old) => (old ? { ...old, isFlowRunning: true } : old)
            );
            setThreadOptimisticRunning(qc, threadId, false);
          },
        });
      } catch (err) {
        // Lost the response after the input was accepted. It is stored and the
        // turn usually carries on, so this is not a failed input.
        if (started) return null;
        throw err;
      }
    },
    onSuccess: (message, { threadId }) => {
      if (!message) return;
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        reconcileWithMessage(old, message, 'replace')
      );
    },
    // Take back only this input: the list may have changed since.
    onError: (_e, { threadId, messageId }, context) => {
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        old.map((m) =>
          m.id === messageId
            ? {
                ...m,
                values: m.values?.filter((v) => v.id !== context?.inputId),
              }
            : m
        )
      );
      toast.error('There was an error posting your form input');
    },
    // The response ends when the turn does, or when the input was refused.
    // Either way the thread itself now says whether it is running.
    onSettled: (message, _e, { threadId }) => {
      setThreadOptimisticRunning(qc, threadId, false);
      // Null: the response was lost, so the messages come from the server too.
      if (message === null)
        qc.invalidateQueries({ queryKey: messagesKeys.list(threadId) });
      return qc.invalidateQueries({
        queryKey: threadsKeys.detail(workspaceId, threadId),
      });
    },
    retry: false,
  });

  return {
    addInputToMessageMutation,
  };
}

type AnswerRequestArgs = {
  threadId: string;
  messageId: string;
  valueId: string;
  value: unknown;
  /** The request's own channels: its answer is matched back to it by them. */
  channels: Record<string, number>;
};

/** Answers a waiting `_request` output, which lets its turn carry on. */
export function useAnswerRequest() {
  const qc = useQueryClient();
  const { workspaceId } = useChatContext();
  const { userId, displayName: userName } = useChatIdentity();
  const service = useChatService();

  return useMutation<
    Message | null,
    Error,
    AnswerRequestArgs,
    { answerId: string }
  >({
    onMutate: async ({ threadId, messageId, value, channels }) => {
      await qc.cancelQueries({ queryKey: messagesKeys.list(threadId) });
      const answerId = `temp-${randomUUID()}-answer`;

      // The answer shows at once, so the request cannot be answered twice.
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        old.map((m) =>
          m.id === messageId
            ? {
                ...m,
                values: [
                  ...(m.values ?? []),
                  {
                    id: answerId,
                    type: MessageValueType.INPUT,
                    name: '_request',
                    value,
                    channels,
                    createdAt: new Date(),
                    createdBy: userName || 'You',
                    createdByUserId: userId ?? undefined,
                  },
                ],
              }
            : m
        )
      );

      // Show the turn as running until the server confirms it, below.
      setThreadOptimisticRunning(qc, threadId, true);

      return { answerId };
    },
    mutationFn: async ({ threadId, messageId, valueId, value }) => {
      if (!service.answerRequest)
        throw new Error('This chat cannot answer a request');
      let started = false;
      try {
        return await service.answerRequest({
          messageId,
          valueId,
          value,
          // The server sends no thread update when an answered turn starts,
          // only when it ends. Writing it here opens the thread's live stream.
          onStarted: () => {
            started = true;
            qc.setQueryData<MessageThread>(
              threadsKeys.detail(workspaceId, threadId),
              (old) => (old ? { ...old, isFlowRunning: true } : old)
            );
            setThreadOptimisticRunning(qc, threadId, false);
          },
        });
      } catch (err) {
        // Lost the response after the answer was accepted. It is stored and the
        // turn usually carries on, so this is not a failed answer.
        if (started) return null;
        throw err;
      }
    },
    onSuccess: (message, { threadId }) => {
      if (!message) return;
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        reconcileWithMessage(old, message, 'replace')
      );
    },
    // Take back only the answer: the list may have changed since.
    onError: (_e, { threadId, messageId }, context) => {
      qc.setQueryData<Message[]>(messagesKeys.list(threadId), (old = []) =>
        old.map((m) =>
          m.id === messageId
            ? {
                ...m,
                values: m.values?.filter((v) => v.id !== context?.answerId),
              }
            : m
        )
      );
      toast.error('Failed to continue');
    },
    // The answer's response ends when the turn does, or when the answer was
    // refused. Either way the thread itself now says whether it is running.
    onSettled: (message, _e, { threadId }) => {
      setThreadOptimisticRunning(qc, threadId, false);
      // Null: the response was lost, so the messages come from the server too.
      if (message === null)
        qc.invalidateQueries({ queryKey: messagesKeys.list(threadId) });
      return qc.invalidateQueries({
        queryKey: threadsKeys.detail(workspaceId, threadId),
      });
    },
    retry: false,
  });
}
