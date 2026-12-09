import type { LlmCost } from '@/domains/flowruns/model';

/**
 * Three decimals, as the design shows it ($0.049). A turn under a tenth of a
 * cent reads "<$0.001" rather than a misleading $0.000.
 */
export const formatCost = (usd: number): string => {
  if (usd > 0 && usd < 0.001) return '<$0.001';
  return `$${usd.toFixed(3)}`;
};

export const formatTokens = (count: number): string => count.toLocaleString();

/** True when some calls had no known price, so `costUsd` understates. */
export const isPartialCost = (cost: LlmCost): boolean => cost.unpricedCalls > 0;

export const COST_ESTIMATE_NOTE =
  "Estimated in USD from model providers' public list prices. Actual charges can differ.";
