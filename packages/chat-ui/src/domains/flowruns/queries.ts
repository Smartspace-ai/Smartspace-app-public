import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { ChatService } from '@/platform/chat';
import { useChatService } from '@/platform/chat';

import { useThreadIsRunning } from '@/domains/threads/queries';
import { useWorkspace } from '@/domains/workspaces/queries';

import { useIsDraftThreadId } from '@/shared/utils/threadId';

import { flowRunsKeys } from './queryKeys';

/**
 * Read the current flow-run variable values for a thread. The chat
 * variables form seeds initial UI state from this and rerenders when
 * the cache invalidates.
 */
export function useFlowRunVariables(flowRunId?: string) {
  const service = useChatService();
  return useQuery({
    ...queryOptions({
      queryKey: flowRunsKeys.variables(flowRunId ?? ''),
      queryFn: () => service.fetchFlowRunVariables(flowRunId ?? ''),
      staleTime: 30_000,
    }),
    enabled: !!flowRunId,
  });
}

export const threadCostOptions = ({
  service,
  threadId,
}: {
  service: ChatService;
  threadId: string;
}) =>
  queryOptions({
    queryKey: flowRunsKeys.cost(threadId),
    queryFn: () => {
      if (!service.fetchThreadCost) throw new Error('fetchThreadCost missing');
      return service.fetchThreadCost(threadId);
    },
  });

/**
 * The thread's estimated LLM cost, in total and per message. Undefined for a
 * draft thread, a service without `fetchThreadCost`, or a workspace that does
 * not show pricing (the API refuses the read there). Refetches when the
 * thread's flow stops running, since that is when a message's cost is final.
 * One query per thread, so every reader of its cost shares the cache entry.
 */
export function useThreadCost(
  workspaceId: string | undefined,
  threadId: string | undefined
) {
  const service = useChatService();
  // Reactive: a new thread stops being a draft when its first message is sent,
  // and the query must switch on then.
  const isDraft = useIsDraftThreadId(threadId);
  const { data: workspace } = useWorkspace(workspaceId ?? '');
  const enabled =
    !!threadId &&
    !isDraft &&
    !!service.fetchThreadCost &&
    !!workspace?.showPricing;
  const query = useQuery({
    ...threadCostOptions({ service, threadId: threadId ?? '' }),
    enabled,
  });

  const isRunning = useThreadIsRunning(workspaceId, threadId);
  const wasRunning = useRef(isRunning);
  const { refetch } = query;
  useEffect(() => {
    // Every message reads this hook, so every one sees the run end: join the
    // request already in flight rather than cancel it and send another.
    if (wasRunning.current && !isRunning && enabled)
      void refetch({ cancelRefetch: false });
    wasRunning.current = isRunning;
  }, [isRunning, enabled, refetch]);

  // A disabled query still returns its cache, so a workspace that turns
  // pricing off would keep showing what was read before.
  return enabled ? query : { ...query, data: undefined };
}
