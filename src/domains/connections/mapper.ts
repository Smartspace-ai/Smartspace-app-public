import { ChatZod } from '@smartspace/api-client';
import type { z } from 'zod';

import type { MyConnection } from './model';

const { myConnectionsGetMyConnectionsResponseItem: myConnectionItemSchema } =
  ChatZod;

type MyConnectionDto = z.infer<typeof myConnectionItemSchema>;

export function mapMyConnectionDtoToModel(dto: MyConnectionDto): MyConnection {
  return {
    id: dto.id,
    name: dto.name,
    kind: dto.kind,
    // A kind this app does not know gets neither a key field nor a sign-in.
    authType:
      dto.authType === 'oauth' || dto.authType === 'apiKey'
        ? dto.authType
        : 'other',
    hasValue: dto.hasValue,
    modifiedAt: dto.modifiedAt ? new Date(dto.modifiedAt) : null,
  };
}
