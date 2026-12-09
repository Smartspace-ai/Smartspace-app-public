import { Info } from 'lucide-react';
import type { FC } from 'react';

import type { LlmCost } from '@/domains/flowruns/model';

import { formatCost, isPartialCost } from '@/shared/utils/formatCost';

import { UsageInfo } from './UsageBreakdown';

/**
 * A message's estimated cost in its meta row, with the breakdown on hover or
 * focus. Renders nothing when the message made no model calls, rather than a
 * misleading $0.000.
 */
export const MessageCost: FC<{ cost: LlmCost | undefined }> = ({ cost }) => {
  if (!cost || cost.calls === 0) return null;
  return (
    <>
      <span className="opacity-40">·</span>
      <UsageInfo cost={cost}>
        <button
          type="button"
          aria-label={`Usage breakdown, ${formatCost(cost.costUsd)}`}
          className="ss-chat-message__cost inline-flex items-center gap-1 whitespace-nowrap rounded hover:text-foreground focus-visible:text-foreground"
        >
          {formatCost(cost.costUsd)}
          {isPartialCost(cost) && (
            <span className="text-amber-600 dark:text-amber-400">partial</span>
          )}
          <Info className="h-3 w-3" aria-hidden />
        </button>
      </UsageInfo>
    </>
  );
};
