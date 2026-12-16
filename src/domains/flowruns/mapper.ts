import { ChatZod } from '@smartspace/api-client';
import type { z } from 'zod';

import type { LlmCost, ThreadCost } from '@smartspace/chat-ui';

import { FlowRunVariables } from './model';

const { flowRunsGetInvocationsResponse: invocationsSchema } = ChatZod;

type InvocationsDto = z.infer<typeof invocationsSchema>;

export function mapFlowRunVariablesDtoToModel(dto: unknown): FlowRunVariables {
  return dto as FlowRunVariables;
}

const noCost = (): LlmCost => ({
  costUsd: 0,
  calls: 0,
  unpricedCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
});

/**
 * Sum a thread's invocations into its total and a cost per message. An
 * invocation's message is its `triggerSubjectId`; one without (the run that
 * starts a new thread) counts toward the total only.
 */
export function mapInvocationsToThreadCost(dto: InvocationsDto): ThreadCost {
  const total = noCost();
  const byMessageId: Record<string, LlmCost> = {};
  for (const invocation of dto) {
    const messageId = invocation.triggerSubjectId;
    const message = messageId ? (byMessageId[messageId] ??= noCost()) : null;
    for (const usage of invocation.usage) {
      for (const cost of message ? [total, message] : [total]) {
        cost.costUsd += usage.costUsd;
        cost.calls += usage.calls;
        cost.unpricedCalls += usage.unpricedCalls;
        cost.inputTokens += usage.inputTokens;
        cost.outputTokens += usage.outputTokens;
        cost.reasoningTokens += usage.reasoningOutputTokens;
      }
    }
  }
  return { total, byMessageId };
}
