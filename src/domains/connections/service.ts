import { ChatApi, ChatZod } from '@smartspace/api-client';

import { parseOrThrow } from '@/platform/validation';

import { mapMyConnectionDtoToModel } from './mapper';
import type { ConnectionSignInResult, MyConnection } from './model';

const {
  myConnectionsGetMyConnectionsResponse: myConnectionsResponseSchema,
  myConnectionsSetMyConnectionValueBody: setMyConnectionValueBodySchema,
  myConnectionsStartMyConnectionSignInBody: startSignInBodySchema,
  myConnectionsStartMyConnectionSignInResponse: startSignInResponseSchema,
  myConnectionsCompleteMyConnectionSignInBody: completeSignInBodySchema,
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

/**
 * Starts a sign-in and answers the provider address to send the person to.
 * `appOrigin` is this app's origin, which the sign-in comes back to.
 */
export async function startMyConnectionSignIn(
  id: string,
  appOrigin: string
): Promise<string> {
  const body = parseOrThrow(
    startSignInBodySchema,
    { appOrigin },
    `POST /me/connections/${id}/sign-in (body)`
  );
  const response = await chatApi.myConnectionsStartMyConnectionSignIn(id, body);
  return parseOrThrow(
    startSignInResponseSchema,
    response.data,
    `POST /me/connections/${id}/sign-in`
  ).authorizeUrl;
}

export async function completeMyConnectionSignIn(
  id: string,
  result: ConnectionSignInResult
): Promise<void> {
  const body = parseOrThrow(
    completeSignInBodySchema,
    result,
    `POST /me/connections/${id}/sign-in/complete (body)`
  );
  await chatApi.myConnectionsCompleteMyConnectionSignIn(id, body);
}
