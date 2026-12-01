import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { connectionsKeys } from './queryKeys';
import { deleteMyConnectionValue, setMyConnectionValue } from './service';

type SetVars = { id: string; value: string };

/** Sets or replaces the signed-in person's own key on a connector. */
export function useSetMyConnectionValue() {
  const qc = useQueryClient();
  return useMutation<void, Error, SetVars>({
    mutationFn: ({ id, value }) => setMyConnectionValue(id, value),
    // The variables hold the key: drop the cache entry as soon as it settles.
    gcTime: 0,
    onError: () => toast.error('Failed to save your key'),
    onSettled: () => qc.invalidateQueries({ queryKey: connectionsKeys.list() }),
  });
}

/** Removes the signed-in person's own key from a connector. */
export function useDeleteMyConnectionValue() {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => deleteMyConnectionValue(id),
    onError: () => toast.error('Failed to remove your key'),
    onSettled: () => qc.invalidateQueries({ queryKey: connectionsKeys.list() }),
  });
}
