export type FlowRunVariables = Record<string, unknown>;

/**
 * Estimated LLM spend, in USD, from providers' public list prices. `costUsd`
 * sums the priced calls only; `unpricedCalls` counts the calls it leaves out,
 * so a non-zero count makes the figure partial. Token counts sum every call,
 * priced or not.
 */
export type LlmCost = {
  costUsd: number;
  calls: number;
  unpricedCalls: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
};

/**
 * A thread's LLM cost: the whole thread, and each message that ran a flow.
 * The total also holds invocations that belong to no message (the run a new
 * thread starts), so it can exceed the sum of `byMessageId`.
 */
export type ThreadCost = {
  total: LlmCost;
  byMessageId: Record<string, LlmCost>;
};
