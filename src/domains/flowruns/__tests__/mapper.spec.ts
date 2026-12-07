import { describe, expect, it } from 'vitest';

import { makeInvocation, makeInvocationUsage } from '@/test/factories';

import { mapInvocationsToThreadCost } from '../mapper';

const usage = (costUsd: number, calls: number, unpricedCalls = 0) =>
  makeInvocationUsage({ costUsd, calls, unpricedCalls });

describe('mapInvocationsToThreadCost', () => {
  it('gives each message the cost of its own invocations, and the thread all of them', () => {
    // Break: key by invocationIndex instead of triggerSubjectId, or leave out
    // invocations with no subject from the total.
    const cost = mapInvocationsToThreadCost([
      makeInvocation({
        invocationIndex: 0,
        triggerSubjectId: null,
        usage: [usage(0.001, 1)],
      }),
      makeInvocation({
        invocationIndex: 1,
        triggerSubjectId: 'message-a',
        usage: [usage(0.002, 1), usage(0.003, 2)],
      }),
      makeInvocation({
        invocationIndex: 2,
        triggerSubjectId: 'message-b',
        usage: [usage(0.004, 1)],
      }),
    ]);

    expect(cost.byMessageId).toEqual({
      'message-a': { costUsd: 0.005, calls: 3, unpricedCalls: 0 },
      'message-b': { costUsd: 0.004, calls: 1, unpricedCalls: 0 },
    });
    expect(cost.total.costUsd).toBeCloseTo(0.01);
    expect(cost.total.calls).toBe(5);
  });

  it('adds up a message that ran more than one invocation', () => {
    // Nothing stops two invocations naming one message; both count toward it.
    const cost = mapInvocationsToThreadCost([
      makeInvocation({
        triggerSubjectId: 'message-a',
        usage: [usage(0.001, 1)],
      }),
      makeInvocation({
        triggerSubjectId: 'message-a',
        usage: [usage(0.002, 1)],
      }),
    ]);

    expect(cost.byMessageId['message-a'].costUsd).toBeCloseTo(0.003);
    expect(cost.byMessageId['message-a'].calls).toBe(2);
  });

  it('carries unpriced calls to the message and the total', () => {
    // Break: drop unpricedCalls from the sum.
    const cost = mapInvocationsToThreadCost([
      makeInvocation({
        triggerSubjectId: 'message-a',
        usage: [usage(0.002, 3, 1)],
      }),
    ]);

    expect(cost.byMessageId['message-a'].unpricedCalls).toBe(1);
    expect(cost.total.unpricedCalls).toBe(1);
  });

  it('is empty for a thread with no invocations', () => {
    expect(mapInvocationsToThreadCost([])).toEqual({
      total: { costUsd: 0, calls: 0, unpricedCalls: 0 },
      byMessageId: {},
    });
  });
});
