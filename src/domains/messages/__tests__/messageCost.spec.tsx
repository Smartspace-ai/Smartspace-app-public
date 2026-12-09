import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createFakeChatService,
  renderWithChat,
} from '@/test/chatProviderHarness';
import {
  MessageList,
  MessageValueType,
  type LlmCost,
  type Message,
  type MessageThread,
  type Workspace,
} from '@smartspace/chat-ui';

/**
 * A reply shows its message's estimated cost in its meta row, and the usage
 * breakdown on hover, once the workspace shows pricing.
 *
 * NOTE: `@smartspace/chat-ui` resolves to the package's built `dist`, so run
 * `pnpm --filter @smartspace/chat-ui build` after editing its source or this
 * asserts against the previous build. CI is safe — install runs `prepare`.
 */

const WORKSPACE_ID = '980ec9fd-273a-4692-bb89-1cef7230a4b9';
const THREAD_ID = '69441647-2a3e-45ad-ab61-af59a4e95929';
const MESSAGE_ID = '512e3c54-cbd6-450a-b46f-29be1d49af50';
const OTHER_MESSAGE_ID = 'c0a8012e-7c4f-4d3a-9b61-2f1e5d6a7b8c';
const AT = new Date('2026-12-08T20:42:03Z');

const workspace = {
  id: WORKSPACE_ID,
  name: 'Research',
  tags: [],
  showSources: false,
  showPricing: true,
  dataSpaces: [],
  favorited: false,
  summary: '',
  firstPrompt: '',
  variables: {},
  supportsFiles: false,
  avatarName: 'Research',
} as unknown as Workspace;

const thread: MessageThread = {
  id: THREAD_ID,
  createdAt: AT,
  createdBy: 'System',
  createdByUserId: '',
  isFlowRunning: false,
  lastUpdatedAt: AT,
  lastUpdatedByUserId: '',
  name: 'Cost',
  totalMessages: 1,
  pinned: false,
  workSpaceId: WORKSPACE_ID,
  summaryEmittedAt: 0,
};

const reply = (id: string, text: string): Message => ({
  id,
  createdAt: AT,
  createdBy: 'System',
  hasComments: false,
  messageThreadId: THREAD_ID,
  values: [
    {
      id: `${id}-response`,
      name: 'response',
      type: MessageValueType.OUTPUT,
      value: text,
      channels: {},
      createdAt: AT,
      createdBy: 'System',
    },
  ],
});

const llmCost = (overrides: Partial<LlmCost>): LlmCost => ({
  costUsd: 0,
  calls: 1,
  unpricedCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  ...overrides,
});

const renderWithCost = (
  byMessageId: Record<string, LlmCost>,
  messages: Message[] = [reply(MESSAGE_ID, 'Paris.')]
) =>
  renderWithChat(<MessageList />, {
    workspaceId: WORKSPACE_ID,
    threadId: THREAD_ID,
    service: createFakeChatService({
      fetchMessages: async () => messages,
      fetchThread: async () => thread,
      fetchWorkspace: async () => workspace,
      fetchThreadCost: async () => ({
        total: llmCost({ costUsd: 1 }),
        byMessageId,
      }),
    }),
  });

describe('message cost', () => {
  it("shows the message's own cost, and its token breakdown on hover", async () => {
    // Break: read the thread total instead of byMessageId[message.id], or
    // drop the cost from MessageBubble's meta row.
    renderWithCost({
      [MESSAGE_ID]: llmCost({
        costUsd: 0.049,
        inputTokens: 10240,
        outputTokens: 2600,
      }),
      'another-message': llmCost({ costUsd: 0.5 }),
    });

    const cost = await screen.findByRole('button', {
      name: 'Usage breakdown, $0.049',
    });
    fireEvent.mouseOver(cost);

    expect(await screen.findByText('Usage breakdown')).toBeTruthy();
    expect(screen.getByText((10240).toLocaleString())).toBeTruthy();
    expect(screen.getByText((2600).toLocaleString())).toBeTruthy();
    expect(screen.getByText('Not reported')).toBeTruthy();
  });

  it('shows no cost for a message that made no model calls', async () => {
    // Break: render MessageCost whatever the call count, which paints $0.000.
    renderWithCost(
      {
        [MESSAGE_ID]: llmCost({ calls: 0 }),
        [OTHER_MESSAGE_ID]: llmCost({ costUsd: 0.046 }),
      },
      [reply(MESSAGE_ID, 'Paris.'), reply(OTHER_MESSAGE_ID, 'Berlin.')]
    );

    // The other message's cost showing means the thread's cost has loaded.
    expect(
      await screen.findByRole('button', { name: 'Usage breakdown, $0.046' })
    ).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: /Usage breakdown/ })
    ).toHaveLength(1);
  });
});
