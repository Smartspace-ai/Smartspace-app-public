import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  SignInCancelledError,
  SignInRefusedError,
} from '@/platform/oauth/signInPopup';

import type { ConnectionSignInResult } from './model';
import { connectionsKeys } from './queryKeys';
import {
  completeMyConnectionSignIn,
  deleteMyConnectionValue,
  setMyConnectionValue,
  startMyConnectionSignIn,
} from './service';

type SetVars = { id: string; value: string };

/** Sets or replaces the signed-in person's own key on a connector. */
export function useSetMyConnectionValue() {
  const qc = useQueryClient();
  return useMutation<void, Error, SetVars>({
    mutationFn: ({ id, value }) => setMyConnectionValue(id, value),
    // The variables hold the key: the entry is dropped once no row observes it.
    gcTime: 0,
    onError: () => toast.error('Failed to save your key'),
    onSettled: () => qc.invalidateQueries({ queryKey: connectionsKeys.list() }),
  });
}

type SignInVars = {
  id: string;
  /** This app's origin: the install's sign-in address sends the person back to its callback page. */
  appOrigin: string;
  /** Takes the person to the provider and resolves with what it hands back. */
  authorize: (authorizeUrl: string) => Promise<ConnectionSignInResult>;
};

/**
 * Signs the person in to a connector: starts the sign-in, sends them to the
 * provider through `authorize`, and finishes it with the code that comes back.
 */
export function useSignInToMyConnection() {
  const qc = useQueryClient();
  return useMutation<void, Error, SignInVars>({
    mutationFn: async ({ id, appOrigin, authorize }) => {
      const authorizeUrl = await startMyConnectionSignIn(id, appOrigin);
      await completeMyConnectionSignIn(id, await authorize(authorizeUrl));
    },
    // The variables carry the step that receives the one-time code.
    gcTime: 0,
    // A refusal at the provider says so, apart from a failure here.
    onError: (error) => {
      if (error instanceof SignInRefusedError) toast.error(error.message);
      else if (!(error instanceof SignInCancelledError))
        toast.error('Failed to sign in');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: connectionsKeys.list() }),
  });
}

/** Removes the signed-in person's own key or sign-in from a connector. */
export function useDeleteMyConnectionValue({ signIn = false } = {}) {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => deleteMyConnectionValue(id),
    onError: () =>
      toast.error(signIn ? 'Failed to sign out' : 'Failed to remove your key'),
    onSettled: () => qc.invalidateQueries({ queryKey: connectionsKeys.list() }),
  });
}
