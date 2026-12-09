import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { makeInvocation, makeInvocationUsage } from '@/test/factories';
import { server } from '@/test/mocks/server';

import { fetchThreadCost } from '../service';

const THREAD_ID = '69441647-2a3e-45ad-ab61-af59a4e95929';
const MESSAGE_ID = '512e3c54-cbd6-450a-b46f-29be1d49af50';

describe('fetchThreadCost', () => {
  it("reads the thread's invocations and returns its cost", async () => {
    // Break: call another generated method, or parse with another schema.
    let requestedId: string | undefined;
    server.use(
      http.get('*/flowruns/:flowRunId/invocations', ({ params }) => {
        requestedId = params.flowRunId as string;
        return HttpResponse.json([
          makeInvocation({
            triggerSubjectId: MESSAGE_ID,
            usage: [
              makeInvocationUsage({
                costUsd: 0.25,
                calls: 2,
                unpricedCalls: 1,
              }),
            ],
          }),
        ]);
      })
    );

    const cost = await fetchThreadCost(THREAD_ID);

    expect(requestedId).toBe(THREAD_ID);
    expect(cost.byMessageId[MESSAGE_ID]).toMatchObject({
      costUsd: 0.25,
      calls: 2,
      unpricedCalls: 1,
    });
    expect(cost.total.costUsd).toBe(0.25);
  });

  it('rejects a body that is not a list of invocations', async () => {
    server.use(
      http.get('*/flowruns/:flowRunId/invocations', () =>
        HttpResponse.json({ data: [] })
      )
    );

    await expect(fetchThreadCost(THREAD_ID)).rejects.toMatchObject({
      type: 'ValidationError',
    });
  });
});
