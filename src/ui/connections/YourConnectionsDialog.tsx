import { useState } from 'react';

import {
  useDeleteMyConnectionValue,
  useMyConnections,
  useSetMyConnectionValue,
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
}

/**
 * The connected tools that need a key of the signed-in person's own, and a
 * place to set, replace or remove it. Keys are write-only: a row says whether
 * one is set and when, never what it is.
 */
export function YourConnectionsDialog({ open, onClose }: Props) {
  const connections = useMyConnections({ enabled: open });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Your connections</DialogTitle>
          <DialogDescription>
            Some tools need a key of your own. It is used only in runs for you.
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
          {connections.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No tool you can use needs a key of your own.
            </p>
          )}
          {connections.data?.map((connection) => (
            <ConnectionRow key={connection.id} connection={connection} />
          ))}
        </div>

        <DialogFooter className="mt-2">
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConnectionRow({ connection }: { connection: MyConnection }) {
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

export default YourConnectionsDialog;
