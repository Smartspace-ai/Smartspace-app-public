import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useMyConnections } from '@/domains/connections';

import { Button } from '@/shared/ui/mui-compat/button';

import { parseDateTimeHuman, type MessageRequest } from '@smartspace/chat-ui';

import { YourConnectionsDialog } from './YourConnectionsDialog';

/** The `_request` value the LLM block sends when a person isn't connected to a tool. */
type ConnectionRequest = {
  kind: 'connection';
  /** The model's own sentence to the person. */
  message?: string;
  connection: { connectorId: string; name: string; authType: string };
};

function isConnectionRequest(value: unknown): value is ConnectionRequest {
  if (!value || typeof value !== 'object') return false;
  const { kind, connection } = value as Record<string, unknown>;
  if (kind !== 'connection' || !connection || typeof connection !== 'object')
    return false;
  const { connectorId, name } = connection as Record<string, unknown>;
  return typeof connectorId === 'string' && typeof name === 'string';
}

/** Draws the requests this app knows. Any other kind falls back to its text. */
export const renderMessageRequest = (request: MessageRequest) =>
  isConnectionRequest(request.value) ? (
    <ConnectionRequestCard request={request} asked={request.value} />
  ) : null;

interface Props {
  request: MessageRequest;
  asked: ConnectionRequest;
}

/**
 * The model asked the person to connect a tool, and the turn is waiting.
 * Connecting from this card carries the turn on by itself. Connected some
 * other way, the card offers Continue.
 */
export function ConnectionRequestCard({ request, asked }: Props) {
  const { connectorId, name, authType } = asked.connection;
  const usesKey = authType === 'apiKey';
  const live = request.state === 'waiting' && request.canAnswer;

  const connections = useMyConnections({ enabled: live });
  const connected =
    connections.data?.find((c) => c.id === connectorId)?.hasValue ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  // Set when the person starts connecting from this card.
  const connectingHere = useRef(false);
  // Set when the person answers from this card.
  const answeredHere = useRef(false);
  const doneRef = useRef<HTMLElement>(null);
  const { submit } = request;
  useEffect(() => {
    if (!live || !connected || !connectingHere.current) return;
    connectingHere.current = false;
    answeredHere.current = true;
    setDialogOpen(false);
    submit({ connected: true });
  }, [live, connected, submit]);

  const answeredConnected =
    request.state === 'answered' &&
    (request.answer as { connected?: unknown } | null)?.connected === true;

  // The button they pressed goes away with the full card, so focus moves to
  // the line that replaces it instead of dropping to the top of the page.
  useEffect(() => {
    if (!answeredConnected || !answeredHere.current) return;
    answeredHere.current = false;
    doneRef.current?.focus({ preventScroll: true });
  }, [answeredConnected]);

  // Done: the request shrinks to one line, out of the answer's way.
  if (answeredConnected) {
    return (
      <section
        ref={doneRef}
        tabIndex={-1}
        aria-label={`${name} connected`}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs text-muted-foreground"
      >
        <Check aria-hidden className="h-3.5 w-3.5 text-primary" />
        {name} connected
      </section>
    );
  }

  return (
    <section
      aria-label={`Connect ${name}`}
      className="max-w-xl space-y-3 rounded-lg border border-border bg-secondary/60 p-4"
    >
      <span className="inline-block rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        Connection setup
      </span>
      <div className="space-y-1">
        <p className="text-sm font-medium">
          Connect {name} to complete this task
        </p>
        <p className="text-sm text-muted-foreground">
          {asked.message ||
            (usesKey
              ? 'Add your key to carry on.'
              : 'Sign in and approve access to carry on.')}
        </p>
      </div>

      <div className="flex items-center gap-3">
        {request.state === 'expired' ? (
          <p className="text-xs text-muted-foreground">
            Expired. Ask again to connect.
          </p>
        ) : request.state === 'answered' ? (
          <p className="text-xs text-muted-foreground">Not connected</p>
        ) : !request.canAnswer ? (
          <p className="text-xs text-muted-foreground">
            Waiting for the person who asked to connect.
          </p>
        ) : connected ? (
          <>
            <p className="text-sm">{name} connected</p>
            <Button
              size="sm"
              disabled={request.isAnswering}
              onClick={() => {
                answeredHere.current = true;
                submit({ connected: true });
              }}
            >
              Continue
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            onClick={() => {
              connectingHere.current = true;
              setDialogOpen(true);
            }}
          >
            {usesKey ? 'Add your key' : `Connect ${name}`}
          </Button>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground/80">
          {parseDateTimeHuman(request.createdAt)}
        </span>
      </div>

      {live && (
        <YourConnectionsDialog
          open={dialogOpen}
          onClose={() => {
            connectingHere.current = false;
            setDialogOpen(false);
          }}
          focusId={connectorId}
        />
      )}
    </section>
  );
}
