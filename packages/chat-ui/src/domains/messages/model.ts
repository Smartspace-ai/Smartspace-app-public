import { MessageValueType } from './enums';

export type FileInfo = { id: string; name: string };

export type MessageContentItem = {
  text?: string | null;
  image?: FileInfo | null;
};

export type MessageValue = {
  id: string;
  name: string;
  type: MessageValueType;
  value: unknown;
  channels: Record<string, number>;
  createdAt: Date;
  createdBy: string;
  createdByUserId?: string | null;
};

/**
 * A `_request` output: the run is waiting on the person for something done
 * outside the conversation, such as connecting a tool.
 */
export type MessageRequest = {
  /** What the flow asked for, as it sent it. Its `kind` names the sort of request. */
  value: unknown;
  /** `expired` once a later message exists: only the latest turn can carry on. */
  state: 'waiting' | 'answered' | 'expired';
  /** The answer given, once there is one. */
  answer?: unknown;
  /** True only for the message's sender. Everyone else sees the request read-only. */
  canAnswer: boolean;
  createdAt: Date;
  isAnswering: boolean;
  /** Answers the request, which lets the waiting turn carry on. */
  submit: (value: unknown) => void;
};

export type Message = {
  id?: string | null;
  createdAt: Date;
  createdBy?: string | null;
  hasComments?: boolean;
  createdByUserId?: string | null;
  messageThreadId?: string | null;
  errors?:
    | {
        code: number;
        /**
         * Stable machine-readable category from the backend (e.g.
         * "llm.rate_limit", "llm.context_window") — preferred over the
         * numeric HTTP code for user-facing/localised error text.
         */
        errorCode?: string | null;
        message?: string | null;
        data?: string | null;
        blockId?: string | null;
        /** Trace id of the request that recorded the error, for a support reference. */
        traceId?: string | null;
      }[]
    | null;
  values?: MessageValue[] | null;
  optimistic?: boolean;
};
