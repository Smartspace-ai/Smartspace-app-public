import { ChatApi, ChatZod } from '@smartspace/api-client';

import { parseOrThrow } from '@/platform/validation';

import { mapMyConnectionDtoToModel } from './mapper';
import type { MyConnection } from './model';

const {
  myConnectionsGetMyConnectionsResponse: myConnectionsResponseSchema,
  myConnectionsSetMyConnectionValueBody: setMyConnectionValueBodySchema,
} = ChatZod;
const chatApi = ChatApi.getSmartSpaceChatAPI();

export async function fetchMyConnections(): Promise<MyConnection[]> {
  const response = await chatApi.myConnectionsGetMyConnections();
  const parsed = parseOrThrow(
    myConnectionsResponseSchema,
    response.data,
    'GET /me/connections'
  );
  return parsed.map(mapMyConnectionDtoToModel);
}

export async function setMyConnectionValue(
  id: string,
  value: string
): Promise<void> {
  const body = parseOrThrow(
    setMyConnectionValueBodySchema,
    { value },
    `PUT /me/connections/${id}/value (body)`
  );
  await chatApi.myConnectionsSetMyConnectionValue(id, body);
}

export async function deleteMyConnectionValue(id: string): Promise<void> {
  await chatApi.myConnectionsDeleteMyConnectionValue(id);
}
