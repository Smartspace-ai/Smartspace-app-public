import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createFakeChatService,
  renderHookWithChat,
} from '@/test/chatProviderHarness';
import {
  threadsKeys,
  useThreadCost,
  type ThreadCost,
} from '@smartspace/chat-ui';

/**
 * NOTE: `@smartspace/chat-ui` resolves to the package's built `dist`, so run
 * `pnpm --filter @smartspace/chat-ui build` after editing its source or this
 * asserts against the previous build. CI is safe — install runs `prepare`.
 */

const WORKSPACE_ID = '980ec9fd-273a-4692-bb89-1cef7230a4b9';
const THREAD_ID = '69441647-2a3e-45ad-ab61-af59a4e95929';

const cost = (costUsd: number): ThreadCost => ({
  total: { costUsd, calls: 1, unpricedCalls: 0 },
  byMessageId: {},
});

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

  it('does not ask a service that has no fetchThreadCost', async () => {
    // Forks with an older ChatService keep working and show no cost.
    const { result } = renderHookWithChat(
      () => useThreadCost(WORKSPACE_ID, THREAD_ID),
      {
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        service: createFakeChatService(),
      }
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });
});
