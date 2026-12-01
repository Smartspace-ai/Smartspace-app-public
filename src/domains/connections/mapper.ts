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
    hasValue: dto.hasValue,
    modifiedAt: dto.modifiedAt ? new Date(dto.modifiedAt) : null,
  };
}
