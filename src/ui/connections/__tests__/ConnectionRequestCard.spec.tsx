import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Toaster } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderMessageRequest } from '@/ui/connections/ConnectionRequestCard';

import {
  createFakeChatService,
  renderWithChat,
} from '@/test/chatProviderHarness';
import { server } from '@/test/mocks/server';
import {
  MessageList,
  MessageValueType,
  threadsKeys,
  type Message,
  type MessageThread,
  type MessageValue,
  type Workspace,
} from '@smartspace/chat-ui';

/**
 * The model asked the person to connect a tool and the turn is waiting. These
 * run the real message list with the app's request renderer, a fake chat
 * service, and the connections API faked at the network.
 *
 * NOTE: `@smartspace/chat-ui` resolves to the package's built `dist`, so run
 * `pnpm --filter @smartspace/chat-ui build` after editing its source.
 */

const WORKSPACE_ID = '7c1f0e8b-2a4d-4c3e-9f51-8b6d0a2c4e77';
const THREAD_ID = '3d9a5c21-6f47-4b8e-a0c3-1e5f7b9d2a48';
const MESSAGE_ID = 'f0c9b7a5-1d2e-4f38-8a6b-9c0d1e2f3a4b';
const REQUEST_ID = 'c4d5e6f7-8a9b-4c0d-9e1f-2a3b4c5d6e7f';
const ASKER = { userId: 'asker', displayName: 'Ask Er' };
const AT = new Date('2026-12-14T08:26:00Z');

const xero = {
  id: '140409e0-b365-4c36-a12b-c4694ed90450',
  name: 'Xero',
  kind: 'mcp',
  authType: 'oauth',
  hasValue: false,
  modifiedAt: null,
};
const xeroConnected = {
  ...xero,
  hasValue: true,
  modifiedAt: '2026-12-14T08:00:00.000Z',
};

const workspace = {
  id: WORKSPACE_ID,
  name: 'Finance',
  tags: [],
  showSources: false,
  showPricing: false,
  dataSpaces: [],
  favorited: false,
  summary: '',
  firstPrompt: '',
  variables: {},
  supportsFiles: false,
  avatarName: 'Finance',
} as unknown as Workspace;

const thread: MessageThread = {
  id: THREAD_ID,
  createdAt: AT,
  createdBy: 'System',
  createdByUserId: '',
  isFlowRunning: false,
  lastUpdatedAt: AT,
  lastUpdatedByUserId: '',
  name: 'invoices',
  totalMessages: 1,
  pinned: false,
  workSpaceId: WORKSPACE_ID,
  summaryEmittedAt: 0,
};

const requestValue: MessageValue = {
  id: REQUEST_ID,
  name: '_request',
  type: MessageValueType.OUTPUT,
  value: {
    kind: 'connection',
    message: 'Please connect Xero so I can check your invoices.',
    connection: { connectorId: xero.id, name: 'Xero', authType: 'oauth' },
  },
  channels: { request: 1 },
  createdAt: AT,
  createdBy: 'System',
};
const answerValue: MessageValue = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  name: '_request',
  type: MessageValueType.INPUT,
  value: { connected: true },
  channels: { request: 1 },
  createdAt: AT,
  createdBy: 'Ask Er',
  createdByUserId: ASKER.userId,
};

const asking: Message = {
  id: MESSAGE_ID,
  createdAt: AT,
  createdBy: 'Ask Er',
  createdByUserId: ASKER.userId,
  hasComments: false,
  messageThreadId: THREAD_ID,
  values: [requestValue],
};
const answered: Message = { ...asking, values: [requestValue, answerValue] };

// The sign-in popup, as in YourConnectionsDialog.spec: jsdom opens no window.
function popupWindow() {
  const popup = { location: { href: 'about:blank' }, close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  return popup;
}

function providerAnswers(message: object) {
  const channel = new BroadcastChannel('smartspace.oauth');
  channel.postMessage(message);
  channel.close();
}

afterEach(() => vi.restoreAllMocks());

describe('ConnectionRequestCard', () => {
  // Red when a connection request falls through to the JSON fallback, or the
  // card drops the model's own sentence.
  it('shows a connect card for a connection request, not its JSON', async () => {
    server.use(http.get('*/me/connections', () => HttpResponse.json([xero])));

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    const card = await screen.findByRole('region', { name: 'Connect Xero' });
    expect(
      within(card).getByText(
        'Please connect Xero so I can check your invoices.'
      )
    ).toBeTruthy();
    expect(
      await within(card).findByRole('button', { name: 'Connect Xero' })
    ).toBeTruthy();
    expect(screen.queryByText(/connectorId/)).toBeNull();
  });

  // Red when signing in from the card leaves the turn waiting for another
  // click, answers before the sign-in is stored, or answers anything but this
  // request by its value id.
  it('carries the turn on by itself once the person signs in from the card', async () => {
    let list = [xero];
    server.use(
      http.get('*/me/connections', () => HttpResponse.json(list)),
      http.post('*/me/connections/:id/sign-in', () =>
        HttpResponse.json({
          authorizeUrl: 'https://login.test/authorize?state=state-mine',
        })
      ),
      http.post('*/me/connections/:id/sign-in/complete', () => {
        list = [xeroConnected];
        return new HttpResponse(null, { status: 204 });
      })
    );
    const popup = popupWindow();
    const answerRequest = vi.fn(async () => answered);

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
        answerRequest,
      }),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Xero' })
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'Sign in' })
    );
    await waitFor(() =>
      expect(popup.location.href).toBe(
        'https://login.test/authorize?state=state-mine'
      )
    );
    expect(answerRequest).not.toHaveBeenCalled();

    providerAnswers({ state: 'state-mine', code: 'the-code' });

    await waitFor(() =>
      expect(answerRequest).toHaveBeenCalledWith({
        messageId: MESSAGE_ID,
        valueId: REQUEST_ID,
        value: { connected: true },
        onStarted: expect.any(Function),
      })
    );
    expect(answerRequest).toHaveBeenCalledTimes(1);
    const done = await screen.findByRole('region', { name: 'Xero connected' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(done);
  });

  // Red when a person already connected is asked to connect again, or the
  // turn carries on before they say so.
  it('offers Continue when already connected, and answers only on the click', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );
    const answerRequest = vi.fn(async () => answered);

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
        answerRequest,
      }),
    });

    const card = await screen.findByRole('region', { name: 'Connect Xero' });
    const go = await within(card).findByRole('button', { name: 'Continue' });
    expect(
      within(card).queryByRole('button', { name: 'Connect Xero' })
    ).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(answerRequest).not.toHaveBeenCalled();

    fireEvent.click(go);

    await waitFor(() =>
      expect(answerRequest).toHaveBeenCalledWith({
        messageId: MESSAGE_ID,
        valueId: REQUEST_ID,
        value: { connected: true },
        onStarted: expect.any(Function),
      })
    );
    const done = await screen.findByRole('region', { name: 'Xero connected' });
    expect(within(done).queryByRole('button')).toBeNull();
    expect(document.activeElement).toBe(done);
  });

  // Red when an old request stays answerable after a later message: only the
  // latest turn can carry on.
  it('shows an earlier request as expired, with nothing to press', async () => {
    let asked = 0;
    server.use(
      http.get('*/me/connections', () => {
        asked += 1;
        return HttpResponse.json([xero]);
      })
    );
    const later: Message = {
      id: 'b7c8d9e0-1111-4222-8333-444455556666',
      createdAt: new Date('2026-12-14T08:30:00Z'),
      createdBy: 'Ask Er',
      createdByUserId: ASKER.userId,
      hasComments: false,
      messageThreadId: THREAD_ID,
      values: [
        {
          id: 'b7c8d9e0-1111-4222-8333-444455557777',
          name: 'prompt',
          type: MessageValueType.INPUT,
          value: 'never mind',
          channels: {},
          createdAt: new Date('2026-12-14T08:30:00Z'),
          createdBy: 'Ask Er',
          createdByUserId: ASKER.userId,
        },
      ],
    };

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        // Newest first, as the API answers.
        fetchMessages: async () => [later, asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    const card = await screen.findByRole('region', { name: 'Connect Xero' });
    expect(within(card).getByText(/^Expired/)).toBeTruthy();
    expect(within(card).queryByRole('button')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toBe(0);
  });

  // Red when someone else in the thread can answer the sender's request: the
  // turn would carry on with their connection, not the sender's.
  it('is read-only for anyone but the person who asked', async () => {
    let asked = 0;
    server.use(
      http.get('*/me/connections', () => {
        asked += 1;
        return HttpResponse.json([xeroConnected]);
      })
    );

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: { userId: 'someone-else', displayName: 'Some One' },
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    const card = await screen.findByRole('region', { name: 'Connect Xero' });
    expect(
      within(card).getByText('Waiting for the person who asked to connect.')
    ).toBeTruthy();
    expect(within(card).queryByRole('button')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toBe(0);
  });

  // Red when an answered request can be answered a second time, or keeps
  // its full card above the answer it led to.
  it('shrinks an answered request to one line, with nothing to press', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [answered],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    const card = await screen.findByRole('region', { name: 'Xero connected' });
    expect(document.activeElement).not.toBe(card);
    expect(within(card).queryByRole('button')).toBeNull();
    expect(within(card).queryByText(/to complete this task/)).toBeNull();
    expect(
      within(card).queryByText(
        'Please connect Xero so I can check your invoices.'
      )
    ).toBeNull();
  });

  // Red when the thread waits for the server's word before showing that the
  // turn is carrying on, or still shows it running after the turn ended.
  it('shows the thread as running from the answer until the turn ends', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );
    let finish: (message: Message) => void = () => undefined;
    const answerRequest = vi.fn(
      () => new Promise<Message>((resolve) => (finish = resolve))
    );

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
        answerRequest,
      }),
    });

    const log = await screen.findByRole('log', { name: 'Messages' });
    expect(log.getAttribute('aria-busy')).toBe('false');
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(log.getAttribute('aria-busy')).toBe('true'));

    finish(answered);
    await waitFor(() => expect(log.getAttribute('aria-busy')).toBe('false'));
  });

  // Red when the live stream, which opens on the thread's own running state,
  // never opens for an answered turn: its text would only show at the end.
  it('marks the thread itself as running once the server accepts the answer', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );
    let start: () => void = () => undefined;
    const answerRequest = vi.fn(
      ({ onStarted }: { onStarted?: () => void }) =>
        new Promise<Message>(() => {
          start = () => onStarted?.();
        })
    );

    const { queryClient } = renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
        answerRequest,
      }),
    });
    const detail = threadsKeys.detail(WORKSPACE_ID, THREAD_ID);
    queryClient.setQueryData(detail, thread);

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(answerRequest).toHaveBeenCalled());
    expect(queryClient.getQueryData(detail)).toMatchObject({
      isFlowRunning: false,
    });

    start();

    expect(queryClient.getQueryData(detail)).toMatchObject({
      isFlowRunning: true,
    });
  });

  // Red when losing the response after the answer was accepted is shown as a
  // failed answer: the turn is still going, and cannot be answered again.
  it('stays answered when the response is lost after the turn started', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );
    let messages = [asking];
    const answerRequest = vi.fn(
      async ({ onStarted }: { onStarted?: () => void }): Promise<Message> => {
        messages = [
          {
            ...answered,
            values: [
              requestValue,
              answerValue,
              {
                ...requestValue,
                id: 'a1b2c3d4-0000-4000-8000-000000000002',
                name: 'response',
                value: 'You have three invoices.',
                channels: {},
              },
            ],
          },
        ];
        onStarted?.();
        throw new Error('network');
      }
    );

    renderWithChat(
      <>
        <MessageList />
        <Toaster />
      </>,
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        identity: ASKER,
        renderRequest: renderMessageRequest,
        service: createFakeChatService({
          fetchMessages: async () => messages,
          fetchThread: async () => thread,
          fetchWorkspace: async () => workspace,
          answerRequest,
        }),
      }
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('You have three invoices.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Xero connected' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.queryByText('Failed to continue')).toBeNull();
  });

  // Red when a refused answer leaves the card looking answered, or fails
  // without telling the person.
  it('puts Continue back and says so when the answer fails', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xeroConnected]))
    );
    const answerRequest = vi.fn(async (): Promise<Message> => {
      throw new Error('409');
    });

    renderWithChat(
      <>
        <MessageList />
        <Toaster />
      </>,
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        identity: ASKER,
        renderRequest: renderMessageRequest,
        service: createFakeChatService({
          fetchMessages: async () => [asking],
          fetchThread: async () => thread,
          fetchWorkspace: async () => workspace,
          answerRequest,
        }),
      }
    );

    const card = await screen.findByRole('region', { name: 'Connect Xero' });
    fireEvent.click(
      await within(card).findByRole('button', { name: 'Continue' })
    );

    expect(await screen.findByText('Failed to continue')).toBeTruthy();
    expect(
      await within(card).findByRole('button', { name: 'Continue' })
    ).toBeTruthy();
  });

  // Red when a request this app has no card for shows as raw JSON or as
  // nothing at all.
  it('shows the sentence of a request kind it has no card for', async () => {
    const other: Message = {
      ...asking,
      values: [
        {
          ...requestValue,
          value: {
            kind: 'secret',
            message: 'Add the billing key to carry on.',
          },
        },
      ],
    };

    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      renderRequest: renderMessageRequest,
      service: createFakeChatService({
        fetchMessages: async () => [other],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    expect(
      await screen.findByText('Add the billing key to carry on.')
    ).toBeTruthy();
    expect(screen.queryByText(/"kind"/)).toBeNull();
    expect(screen.queryByRole('region', { name: /^Connect/ })).toBeNull();
  });

  // Red when a host that draws no requests (the admin sandbox) shows the
  // connection request as raw JSON.
  it('shows the request’s sentence where the host draws no requests', async () => {
    renderWithChat(<MessageList />, {
      workspaceId: WORKSPACE_ID,
      threadId: THREAD_ID,
      identity: ASKER,
      service: createFakeChatService({
        fetchMessages: async () => [asking],
        fetchThread: async () => thread,
        fetchWorkspace: async () => workspace,
      }),
    });

    expect(
      await screen.findByText(
        'Please connect Xero so I can check your invoices.'
      )
    ).toBeTruthy();
    expect(screen.queryByText(/connectorId/)).toBeNull();
  });
});
