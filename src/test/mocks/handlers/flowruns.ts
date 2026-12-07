import { http, HttpResponse } from 'msw';

import { makeInvocation } from '@/test/factories';

export const flowRunHandlers = [
  http.get('*/flowruns/:flowRunId/invocations', () =>
    HttpResponse.json([makeInvocation()])
  ),
];
