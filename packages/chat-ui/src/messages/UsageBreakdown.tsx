import Tooltip from '@mui/material/Tooltip';
import type { FC, ReactElement } from 'react';

import type { LlmCost } from '@/domains/flowruns/model';

import {
  COST_ESTIMATE_NOTE,
  formatCost,
  formatTokens,
  isPartialCost,
} from '@/shared/utils/formatCost';

/** The breakdown behind a cost: tokens by kind, then the total spent. */
export const UsageBreakdown: FC<{ cost: LlmCost }> = ({ cost }) => {
  const partial = isPartialCost(cost);
  const rows: [string, string][] = [
    ['Input tokens', formatTokens(cost.inputTokens)],
    ['Output tokens', formatTokens(cost.outputTokens)],
    // Providers that do not report reasoning send 0, so 0 cannot be told
    // apart from a model that did not reason.
    [
      'Reasoning tokens',
      cost.reasoningTokens > 0
        ? formatTokens(cost.reasoningTokens)
        : 'Not reported',
    ],
  ];
  return (
    <div className="ss-usage-breakdown w-60 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg">
      <p className="mb-3 text-sm font-semibold">Usage breakdown</p>
      <dl className="space-y-2 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd
              className={
                value === 'Not reported'
                  ? 'text-muted-foreground'
                  : 'font-medium tabular-nums'
              }
            >
              {value}
            </dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
          <dt className="text-muted-foreground">Total spent</dt>
          <dd className="font-semibold tabular-nums text-primary">
            {formatCost(cost.costUsd)}
          </dd>
        </div>
      </dl>
      {partial && (
        <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
          {cost.unpricedCalls}{' '}
          {cost.unpricedCalls === 1 ? 'call has' : 'calls have'} no known price
          and {cost.unpricedCalls === 1 ? 'is' : 'are'} not in this total.
        </p>
      )}
      <p className="mt-3 text-[0.625rem] leading-snug text-muted-foreground">
        {COST_ESTIMATE_NOTE}
      </p>
    </div>
  );
};

/**
 * Shows the breakdown while the pointer or keyboard focus is on `children`,
 * which must be a focusable element.
 */
export const UsageInfo: FC<{ cost: LlmCost; children: ReactElement }> = ({
  cost,
  children,
}) => (
  <Tooltip
    title={<UsageBreakdown cost={cost} />}
    placement="bottom-end"
    // The card draws its own surface from the theme tokens; MUI's grey
    // tooltip box would sit behind it.
    slotProps={{
      tooltip: { sx: { bgcolor: 'transparent', p: 0, m: 0, maxWidth: 'none' } },
    }}
  >
    {children}
  </Tooltip>
);
