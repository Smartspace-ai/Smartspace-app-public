import { Info } from 'lucide-react';

import {
  formatCost,
  isPartialCost,
  useThreadCost,
  UsageInfo,
} from '@smartspace/chat-ui';

/**
 * What the thread has spent so far, with the usage breakdown on hover or
 * focus. Hidden until the thread has made a model call, and wherever the
 * workspace does not show pricing.
 */
export function ThreadCost({
  workspaceId,
  threadId,
}: {
  workspaceId: string | undefined;
  threadId: string | undefined;
}) {
  const { data } = useThreadCost(workspaceId, threadId);
  if (!data || data.total.calls === 0) return null;
  const { total } = data;

  return (
    <UsageInfo cost={total}>
      <button
        type="button"
        aria-label={`Usage breakdown, ${formatCost(total.costUsd)} spent`}
        className="mr-2 inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary/10 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
      >
        {formatCost(total.costUsd)} spent
        {isPartialCost(total) && (
          <span className="text-amber-600 dark:text-amber-400">partial</span>
        )}
        <Info className="h-3.5 w-3.5" aria-hidden />
      </button>
    </UsageInfo>
  );
}
