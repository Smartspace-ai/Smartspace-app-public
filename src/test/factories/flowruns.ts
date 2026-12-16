import './setup';

import { ChatModels, ChatZod } from '@smartspace/api-client';
import { fake } from 'zod-schema-faker/v4';

const invocationSchema = ChatZod.flowRunsGetInvocationsResponseItem;
const usageSchema = invocationSchema.shape.usage.element;

export const makeInvocationUsage = (
  overrides: Partial<ChatModels.UsageInvocationModelUsage> = {}
): ChatModels.UsageInvocationModelUsage => ({
  ...fake(usageSchema),
  ...overrides,
});

export const makeInvocation = (
  overrides: Partial<ChatModels.UsageFlowRunInvocation> = {}
): ChatModels.UsageFlowRunInvocation => ({
  ...fake(invocationSchema),
  ...overrides,
});
