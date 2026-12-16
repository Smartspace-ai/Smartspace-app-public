import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  authorizeInPopup,
  oauthAppOrigin,
  openSignInPopup,
} from '@/platform/oauth/signInPopup';

import {
  useDeleteMyConnectionValue,
  useMyConnections,
  useSetMyConnectionValue,
  useSignInToMyConnection,
  type MyConnection,
} from '@/domains/connections';

import { Button } from '@/shared/ui/mui-compat/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/mui-compat/dialog';
import { Input } from '@/shared/ui/mui-compat/input';

import { parseDateTimeHuman } from '@smartspace/chat-ui';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Show this one connection only: the dialog was opened to set it up. */
  focusId?: string;
}

/**
 * The connected tools that need a key or a sign-in of the signed-in person's
 * own, and a place to set, replace or remove it. Both are write-only: a row
 * says whether one is set and when, never what it is.
 */
export function YourConnectionsDialog({ open, onClose, focusId }: Props) {
  const connections = useMyConnections({ enabled: open });
  const shown = focusId
    ? connections.data?.filter((connection) => connection.id === focusId)
    : connections.data;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Your connections</DialogTitle>
          <DialogDescription>
            Some tools need a key of your own, or for you to sign in. Either is
            used only in runs for you.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-3">
          {connections.isPending && (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
          {connections.isError && (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-destructive">
                Your connections could not be loaded.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void connections.refetch()}
              >
                Retry
              </Button>
            </div>
          )}
          {shown?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {focusId
                ? "This connection isn't available to you."
                : 'No tool you can use needs a key or sign-in of your own.'}
            </p>
          )}
          {shown?.map((connection) =>
            connection.authType === 'oauth' ? (
              <SignInRow key={connection.id} connection={connection} />
            ) : connection.authType === 'apiKey' ? (
              <KeyRow key={connection.id} connection={connection} />
            ) : (
              <section
                key={connection.id}
                aria-label={connection.name}
                className="space-y-1 rounded-md border border-border p-3"
              >
                <p className="truncate text-sm font-medium">
                  {connection.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  This tool can't be set up here yet.
                </p>
              </section>
            )
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function KeyRow({ connection }: { connection: MyConnection }) {
  const setValue = useSetMyConnectionValue();
  const deleteValue = useDeleteMyConnectionValue();
  // Write-only: held only while the dialog is open, cleared once saved, never
  // filled from fetched data (none exists).
  const [value, setDraft] = useState('');

  const save = () =>
    setValue.mutate(
      { id: connection.id, value },
      { onSuccess: () => setDraft('') }
    );

  return (
    <section
      aria-label={connection.name}
      className="space-y-2 rounded-md border border-border p-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-sm font-medium">{connection.name}</p>
        <p className="shrink-0 text-xs text-muted-foreground">
          {connection.hasValue
            ? `Key set${
                connection.modifiedAt
                  ? ` ${parseDateTimeHuman(connection.modifiedAt)}`
                  : ''
              }`
            : 'No key'}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="password"
          autoComplete="new-password"
          aria-label={`Key for ${connection.name}`}
          placeholder={connection.hasValue ? 'New key' : 'Your key'}
          value={value}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          size="sm"
          onClick={save}
          disabled={!value || setValue.isPending}
        >
          {connection.hasValue ? 'Replace' : 'Save'}
        </Button>
        {connection.hasValue && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => deleteValue.mutate(connection.id)}
            disabled={deleteValue.isPending}
          >
            Remove
          </Button>
        )}
      </div>
    </section>
  );
}

function SignInRow({ connection }: { connection: MyConnection }) {
  const signIn = useSignInToMyConnection();
  const signOut = useDeleteMyConnectionValue({ signIn: true });
  // Ends a sign-in the person walked away from.
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);

  const start = () => {
    // Opened on the click itself: a popup opened after a request is blocked.
    const popup = openSignInPopup();
    if (!popup) {
      toast.error('Allow popups for this site, then sign in again.');
      return;
    }
    const controller = new AbortController();
    waiting.current = controller;
    // Settled through the promise, not mutate's callbacks: those are dropped
    // once the dialog closes, and a start that fails after that would leave
    // the popup open and blank.
    signIn
      .mutateAsync({
        id: connection.id,
        appOrigin: oauthAppOrigin(),
        authorize: (authorizeUrl) =>
          authorizeInPopup(popup, authorizeUrl, controller.signal),
      })
      .catch(() => popup.close());
  };

  return (
    <section
      aria-label={connection.name}
      className="space-y-2 rounded-md border border-border p-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-sm font-medium">{connection.name}</p>
        <p className="shrink-0 text-xs text-muted-foreground">
          {connection.hasValue
            ? `Signed in${
                connection.modifiedAt
                  ? ` ${parseDateTimeHuman(connection.modifiedAt)}`
                  : ''
              }`
            : 'Not signed in'}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {signIn.isPending ? (
          <>
            <p className="text-sm text-muted-foreground">
              Waiting for you to sign in in the other window.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => waiting.current?.abort()}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" onClick={start}>
              {connection.hasValue ? 'Sign in again' : 'Sign in'}
            </Button>
            {connection.hasValue && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => signOut.mutate(connection.id)}
                disabled={signOut.isPending}
              >
                Sign out
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default YourConnectionsDialog;
