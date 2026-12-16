import { queryOptions, useQuery } from '@tanstack/react-query';

import type { MyConnection } from './model';
import { connectionsKeys } from './queryKeys';
import { fetchMyConnections } from './service';

export const myConnectionsOptions = () =>
  queryOptions<MyConnection[]>({
    queryKey: connectionsKeys.list(),
    queryFn: fetchMyConnections,
    refetchOnWindowFocus: false,
  });

/** `enabled` lets a dialog that stays mounted load the list only when open. */
export const useMyConnections = ({ enabled = true } = {}) =>
  useQuery({ ...myConnectionsOptions(), enabled });
