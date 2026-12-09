import { describe, expect, it } from 'vitest';

import { mapMyConnectionDtoToModel } from '@/domains/connections/mapper';

const dto = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'CRM',
  kind: 'mcp',
  authType: 'apiKey',
  hasValue: false,
  modifiedAt: null,
};

describe('mapMyConnectionDtoToModel', () => {
  // Red when the auth type is passed through unchecked, or a kind this app
  // does not know reads as a key to paste.
  it.each([
    ['oauth', 'oauth'],
    ['apiKey', 'apiKey'],
    ['somethingNew', 'other'],
  ])('reads auth type %s as %s', (authType, expected) => {
    expect(mapMyConnectionDtoToModel({ ...dto, authType }).authType).toBe(
      expected
    );
  });
});
