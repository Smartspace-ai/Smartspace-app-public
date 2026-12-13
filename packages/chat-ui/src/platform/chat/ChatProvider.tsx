import React, { createContext, useContext, useMemo } from 'react';

import type { MessageRequest } from '@/domains/messages/model';

import type { ChatService } from './ChatService';

/** Draws a `_request` output. Null means "not one I know": the message text shows instead. */
export type RequestRenderer = (request: MessageRequest) => React.ReactNode;

export type ChatIdentity = {
  userId: string;
  displayName: string;
};

export type ChatContextIds = {
  workspaceId: string;
  /** Empty string when no thread is currently selected (e.g. draft state). */
  threadId: string;
};

type ChatProviderValue = {
  service: ChatService;
  ids: ChatContextIds;
  identity: ChatIdentity;
  renderRequest?: RequestRenderer;
};

const ChatCtx = createContext<ChatProviderValue | null>(null);

export type ChatProviderProps = {
  service: ChatService;
  workspaceId: string;
  threadId: string;
  identity: ChatIdentity;
  /**
   * How the host draws a `_request` output. What a request needs (the person's
   * connections, a sign-in window) lives in the host, not in this package.
   */
  renderRequest?: RequestRenderer;
  children: React.ReactNode;
};

/**
 * Single point of injection for the chat UI subtree. Provides:
 *   - a `ChatService` implementation (backend port)
 *   - the current `{ workspaceId, threadId }` context
 *   - user identity used for optimistic message stamping
 *
 * All message UI components and message/file/thread/workspace hooks read
 * from this provider instead of reaching into platform auth or TanStack
 * Router directly — that is what makes the chat UI portable to a package.
 */
export function ChatProvider({
  service,
  workspaceId,
  threadId,
  identity,
  renderRequest,
  children,
}: ChatProviderProps) {
  const value = useMemo<ChatProviderValue>(
    () => ({
      service,
      ids: { workspaceId, threadId },
      identity: { userId: identity.userId, displayName: identity.displayName },
      renderRequest,
    }),
    // Depend on primitives, not the identity object reference — callers
    // commonly pass a fresh object literal each render (see ChatProviderBridge),
    // which would otherwise bust the memo and re-render every consumer.
    // `service` is included as a ref but is expected to be a stable singleton
    // (the production app passes the module-level `defaultChatService`); a
    // caller that swaps services on every render would correctly re-trigger.
    [
      service,
      workspaceId,
      threadId,
      identity.userId,
      identity.displayName,
      renderRequest,
    ]
  );
  return <ChatCtx.Provider value={value}>{children}</ChatCtx.Provider>;
}

function useChatProviderValue(): ChatProviderValue {
  const ctx = useContext(ChatCtx);
  if (!ctx) {
    throw new Error(
      'Chat hook used outside <ChatProvider>. Wrap your tree in <ChatProvider>.'
    );
  }
  return ctx;
}

export function useChatService(): ChatService {
  return useChatProviderValue().service;
}

export function useChatContext(): ChatContextIds {
  return useChatProviderValue().ids;
}

export function useChatIdentity(): ChatIdentity {
  return useChatProviderValue().identity;
}

export function useRequestRenderer(): RequestRenderer | undefined {
  return useChatProviderValue().renderRequest;
}
