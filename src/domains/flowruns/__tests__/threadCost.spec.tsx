import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createFakeChatService,
  renderHookWithChat,
} from '@/test/chatProviderHarness';
import {
  threadsKeys,
  useThreadCost,
  workspaceKeys,
  type ThreadCost,
  type Workspace,
} from '@smartspace/chat-ui';

/**
 * NOTE: `@smartspace/chat-ui` resolves to the package's built `dist`, so run
 * `pnpm --filter @smartspace/chat-ui build` after editing its source or this
 * asserts against the previous build. CI is safe — install runs `prepare`.
 */

const WORKSPACE_ID = '980ec9fd-273a-4692-bb89-1cef7230a4b9';
const THREAD_ID = '69441647-2a3e-45ad-ab61-af59a4e95929';

const cost = (costUsd: number): ThreadCost => ({
  total: {
    costUsd,
    calls: 1,
    unpricedCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  },
  byMessageId: {},
});

const workspace = (showPricing: boolean) =>
  ({ id: WORKSPACE_ID, name: 'Research', showPricing } as Workspace);

describe('useThreadCost', () => {
  it("refetches when the thread's flow stops running", async () => {
    // Break: drop the effect that refetches when isRunning goes false.
    let fetches = 0;
    const { result, queryClient } = renderHookWithChat(
      () => useThreadCost(WORKSPACE_ID, THREAD_ID),
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        service: createFakeChatService({
          fetchWorkspace: async () => workspace(true),
          fetchThreadCost: async () => cost(++fetches / 100),
        }),
      }
    );
    await waitFor(() => expect(result.current.data?.total.costUsd).toBe(0.01));

    // Let the hook render the running state; Query batches cache notices, so
    // an immediate flip back would only ever be seen as "not running".
    await act(async () => {
      queryClient.setQueryData(threadsKeys.optimisticRunning(THREAD_ID), true);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() => {
      queryClient.setQueryData(threadsKeys.optimisticRunning(THREAD_ID), false);
    });

    await waitFor(() => expect(result.current.data?.total.costUsd).toBe(0.02));
  });

  it('does not ask for the cost while the workspace hides pricing', async () => {
    // Pricing is off unless an admin turns it on; the API refuses the read
    // then. Break: drop the showPricing check from useThreadCost's enabled.
    let fetches = 0;
    const { result, queryClient } = renderHookWithChat(
      () => useThreadCost(WORKSPACE_ID, THREAD_ID),
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        service: createFakeChatService({
          fetchWorkspace: async () => workspace(false),
          fetchThreadCost: async () => cost(++fetches),
        }),
      }
    );

    // Once the workspace has loaded, the hook has decided on it.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(workspaceKeys.byId(WORKSPACE_ID))?.status
      ).toBe('success')
    );
    expect(fetches).toBe(0);
    expect(result.current.data).toBeUndefined();
  });

  it('stops showing the cost once the workspace turns pricing off', async () => {
    // A disabled query keeps its cache. Break: return the query as is.
    const { result, queryClient } = renderHookWithChat(
      () => useThreadCost(WORKSPACE_ID, THREAD_ID),
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        service: createFakeChatService({
          fetchWorkspace: async () => workspace(true),
          fetchThreadCost: async () => cost(0.01),
        }),
      }
    );
    await waitFor(() => expect(result.current.data?.total.costUsd).toBe(0.01));

    act(() => {
      queryClient.setQueryData(
        workspaceKeys.byId(WORKSPACE_ID),
        workspace(false)
      );
    });

    await waitFor(() => expect(result.current.data).toBeUndefined());
  });

  it('does not ask a service that has no fetchThreadCost', async () => {
    // Forks with an older ChatService keep working and show no cost. Break:
    // drop the fetchThreadCost check from useThreadCost's enabled.
    const { result, queryClient } = renderHookWithChat(
      () => useThreadCost(WORKSPACE_ID, THREAD_ID),
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        service: createFakeChatService({
          fetchWorkspace: async () => workspace(true),
        }),
      }
    );

    // Pricing is on, so only the missing method keeps the query off.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(workspaceKeys.byId(WORKSPACE_ID))?.status
      ).toBe('success')
    );
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });
});
