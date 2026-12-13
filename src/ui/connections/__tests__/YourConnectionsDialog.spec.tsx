import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { Toaster } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { YourConnectionsDialog } from '@/ui/connections/YourConnectionsDialog';

import { server } from '@/test/mocks/server';

const crm = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'CRM',
  kind: 'mcp',
  authType: 'apiKey',
  hasValue: false,
  modifiedAt: null,
};
const docs = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Docs',
  kind: 'mcp',
  authType: 'apiKey',
  hasValue: true,
  modifiedAt: '2026-11-30T09:00:00.000Z',
};

function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (node: ReactElement) => (
    <QueryClientProvider client={queryClient}>
      {node}
      <Toaster />
    </QueryClientProvider>
  );
  const result = rtlRender(wrap(ui));
  return { rerender: (next: ReactElement) => result.rerender(wrap(next)) };
}

const xero = {
  id: '44444444-4444-4444-4444-444444444444',
  name: 'Xero',
  kind: 'mcp',
  authType: 'oauth',
  hasValue: false,
  modifiedAt: null,
};

// The sign-in popup: the dialog opens it blank on the click, then sends it to
// the provider. jsdom opens no window, so this stands in for it.
function popupWindow() {
  const popup = { location: { href: 'about:blank' }, close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  return popup;
}

// What the callback page posts when the provider sends the popup back.
function providerAnswers(message: object) {
  const channel = new BroadcastChannel('smartspace.oauth');
  channel.postMessage(message);
  channel.close();
}

afterEach(() => vi.restoreAllMocks());

describe('YourConnectionsDialog', () => {
  // Red when the dialog loads while closed (it stays mounted in the header),
  // or a row stops saying whether the person has a key.
  it('loads only when open, and says which tools have the key set', async () => {
    let asked = 0;
    server.use(
      http.get('*/me/connections', () => {
        asked += 1;
        return HttpResponse.json([crm, docs]);
      })
    );

    const { rerender } = render(
      <YourConnectionsDialog open={false} onClose={vi.fn()} />
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toBe(0);

    rerender(<YourConnectionsDialog open onClose={vi.fn()} />);
    const crmRow = await screen.findByRole('region', { name: 'CRM' });
    expect(within(crmRow).getByText('No key')).toBeTruthy();
    expect(within(crmRow).queryByRole('button', { name: 'Remove' })).toBeNull();
    const docsRow = screen.getByRole('region', { name: 'Docs' });
    expect(within(docsRow).getByText(/^Key set/)).toBeTruthy();
  });

  // Red when a dialog opened to set up one connection lists the others too.
  it('shows only the connection it was opened for', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([crm, docs]))
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} focusId={docs.id} />);

    expect(await screen.findByRole('region', { name: 'Docs' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'CRM' })).toBeNull();
  });

  // Red when a dialog opened for a connection the person cannot use says
  // they have no connections at all.
  it('says the connection it was opened for is not available', async () => {
    server.use(http.get('*/me/connections', () => HttpResponse.json([crm])));

    render(<YourConnectionsDialog open onClose={vi.fn()} focusId={docs.id} />);

    expect(
      await screen.findByText("This connection isn't available to you.")
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'CRM' })).toBeNull();
  });

  // Red when the key goes to another connection, is kept in the field once
  // saved, or the list does not refresh after it.
  it('saves the key for that connection, clears the field and refreshes', async () => {
    let list = [crm];
    let put: { id: string; body: unknown } | null = null;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json(list)),
      http.put('*/me/connections/:id/value', async ({ params, request }) => {
        put = { id: String(params.id), body: await request.json() };
        list = [
          { ...crm, hasValue: true, modifiedAt: new Date().toISOString() },
        ];
        return new HttpResponse(null, { status: 204 });
      })
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'CRM' });
    fireEvent.change(within(row).getByLabelText('Key for CRM'), {
      target: { value: 'my-key' },
    });
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(put).toEqual({ id: crm.id, body: { value: 'my-key' } })
    );
    await waitFor(() =>
      expect(
        (within(row).getByLabelText('Key for CRM') as HTMLInputElement).value
      ).toBe('')
    );
    expect(await within(row).findByText(/^Key set/)).toBeTruthy();
  });

  // Red when Remove deletes another connection's key.
  it('removes the key from that connection', async () => {
    let removed: string | null = null;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([crm, docs])),
      http.delete('*/me/connections/:id/value', ({ params }) => {
        removed = String(params.id);
        return new HttpResponse(null, { status: 204 });
      })
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Docs' });
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(removed).toBe(docs.id));
  });

  // Red when a failed load shows nothing, or Retry does not load again.
  it('says the list failed to load, and Retry loads it', async () => {
    let fail = true;
    server.use(
      http.get('*/me/connections', () =>
        fail
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json([crm])
      )
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const alert = await screen.findByRole('alert');
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('region', { name: 'CRM' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Red when a sign-in connection shows a key field, or Sign out shows while
  // the person is not signed in.
  it('offers sign-in, not a key, on a connection people sign in to', async () => {
    server.use(
      http.get('*/me/connections', () =>
        HttpResponse.json([
          xero,
          {
            ...xero,
            id: '55555555-5555-5555-5555-555555555555',
            name: 'Xero (signed in)',
            hasValue: true,
            modifiedAt: '2026-12-01T09:00:00.000Z',
          },
        ])
      )
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const out = await screen.findByRole('region', { name: 'Xero' });
    const signedIn = screen.getByRole('region', { name: 'Xero (signed in)' });

    expect(within(out).getByText('Not signed in')).toBeTruthy();
    expect(within(out).getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(within(out).queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(within(out).queryByLabelText('Key for Xero')).toBeNull();
    expect(within(signedIn).getByText(/^Signed in/)).toBeTruthy();
    expect(
      within(signedIn).getByRole('button', { name: 'Sign in again' })
    ).toBeTruthy();
    expect(
      within(signedIn).getByRole('button', { name: 'Sign out' })
    ).toBeTruthy();
  });

  // Red when the start names anything but this app, the popup is not sent to
  // the provider, another sign-in's answer finishes this one, or the list is
  // not refreshed after it.
  it('signs in through the provider and finishes only with its own answer', async () => {
    let list = [xero];
    let started: unknown = null;
    let completed: unknown = null;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json(list)),
      http.post('*/me/connections/:id/sign-in', async ({ request }) => {
        started = await request.json();
        return HttpResponse.json({
          authorizeUrl: 'https://login.test/authorize?state=state-mine',
        });
      }),
      http.post(
        '*/me/connections/:id/sign-in/complete',
        async ({ params, request }) => {
          completed = { id: String(params.id), body: await request.json() };
          list = [
            { ...xero, hasValue: true, modifiedAt: new Date().toISOString() },
          ];
          return new HttpResponse(null, { status: 204 });
        }
      )
    );
    const popup = popupWindow();

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(popup.location.href).toBe(
        'https://login.test/authorize?state=state-mine'
      )
    );
    expect(started).toEqual({ appOrigin: window.location.origin });
    expect(
      await within(row).findByText(/Waiting for you to sign in/)
    ).toBeTruthy();

    providerAnswers({ state: 'state-other', code: 'not-mine' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(completed).toBeNull();

    providerAnswers({ state: 'state-mine', code: 'the-code' });
    await waitFor(() =>
      expect(completed).toEqual({
        id: xero.id,
        body: { state: 'state-mine', code: 'the-code' },
      })
    );
    expect(await within(row).findByText(/^Signed in/)).toBeTruthy();
    expect(popup.close).toHaveBeenCalled();
  });

  // Red when a refusal at the provider still finishes the sign-in, says
  // nothing, or reads as a failure here.
  it('says the provider declined when it refuses the sign-in', async () => {
    let completed = false;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xero])),
      http.post('*/me/connections/:id/sign-in', () =>
        HttpResponse.json({
          authorizeUrl: 'https://login.test/authorize?state=state-refused',
        })
      ),
      http.post('*/me/connections/:id/sign-in/complete', () => {
        completed = true;
        return new HttpResponse(null, { status: 204 });
      })
    );
    popupWindow();

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));
    await within(row).findByText(/Waiting for you to sign in/);
    providerAnswers({ state: 'state-refused', error: 'access_denied' });

    expect(await screen.findByText('The sign-in was declined.')).toBeTruthy();
    expect(screen.queryByText('Failed to sign in')).toBeNull();
    expect(completed).toBe(false);
  });

  // Red when a failure here reads as a refusal at the provider.
  it('says the sign-in failed when it cannot be started', async () => {
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xero])),
      http.post('*/me/connections/:id/sign-in', () =>
        HttpResponse.json(
          { status: 503, code: 'connector.sign_in_unavailable' },
          { status: 503 }
        )
      )
    );
    const popup = popupWindow();

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Failed to sign in')).toBeTruthy();
    expect(screen.queryByText(/declined|could not sign you in/)).toBeNull();
    expect(popup.close).toHaveBeenCalled();
  });

  // Red when a start that fails after the dialog closed leaves the popup open
  // and blank.
  it('closes the popup when the sign-in fails to start after the dialog closed', async () => {
    let failStart!: () => void;
    const startFails = new Promise<void>((resolve) => (failStart = resolve));
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xero])),
      http.post('*/me/connections/:id/sign-in', async () => {
        await startFails;
        return HttpResponse.json(
          { status: 503, code: 'connector.sign_in_unavailable' },
          { status: 503 }
        );
      })
    );
    const popup = popupWindow();

    const { rerender } = render(
      <YourConnectionsDialog open onClose={vi.fn()} />
    );
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));
    await within(row).findByText(/Waiting for you to sign in/);
    rerender(<YourConnectionsDialog open={false} onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Xero' })).toBeNull()
    );

    failStart();

    await waitFor(() => expect(popup.close).toHaveBeenCalled());
  });

  // Red when a blocked popup still starts a sign-in nobody can finish.
  it('asks to allow popups and starts nothing when the popup is blocked', async () => {
    let started = false;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xero])),
      http.post('*/me/connections/:id/sign-in', () => {
        started = true;
        return HttpResponse.json({ authorizeUrl: 'https://login.test/a' });
      })
    );
    vi.spyOn(window, 'open').mockReturnValue(null);

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/Allow popups for this site/)).toBeTruthy();
    expect(started).toBe(false);
  });

  // Red when Sign out removes another connection's sign-in, or a failure
  // reads as a key that could not be removed.
  it('signs out of that connection, and says so when it fails', async () => {
    const signedIn = { ...xero, hasValue: true, modifiedAt: null };
    let removed: string | null = null;
    let fail = false;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([signedIn, crm])),
      http.delete('*/me/connections/:id/value', ({ params }) => {
        if (fail) return new HttpResponse(null, { status: 500 });
        removed = String(params.id);
        return new HttpResponse(null, { status: 204 });
      })
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(removed).toBe(xero.id));

    fail = true;
    fireEvent.click(within(row).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Failed to sign out')).toBeTruthy();
  });

  // Red when cancelling reads as a failure, or a late answer still finishes
  // the cancelled sign-in.
  it('cancels a sign-in quietly', async () => {
    let completed = false;
    server.use(
      http.get('*/me/connections', () => HttpResponse.json([xero])),
      http.post('*/me/connections/:id/sign-in', () =>
        HttpResponse.json({
          authorizeUrl: 'https://login.test/authorize?state=state-cancelled',
        })
      ),
      http.post('*/me/connections/:id/sign-in/complete', () => {
        completed = true;
        return new HttpResponse(null, { status: 204 });
      })
    );
    const popup = popupWindow();

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'Xero' });
    fireEvent.click(within(row).getByRole('button', { name: 'Sign in' }));
    await within(row).findByText(/Waiting for you to sign in/);
    fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }));

    expect(
      await within(row).findByRole('button', { name: 'Sign in' })
    ).toBeTruthy();
    expect(popup.close).toHaveBeenCalled();
    providerAnswers({ state: 'state-cancelled', code: 'late' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(completed).toBe(false);
    expect(screen.queryByText('Failed to sign in')).toBeNull();
  });

  // Red when a kind of tool this app does not know is offered a key field.
  it('offers nothing to set on a kind of tool it does not know', async () => {
    server.use(
      http.get('*/me/connections', () =>
        HttpResponse.json([{ ...crm, authType: 'somethingNew' }])
      )
    );

    render(<YourConnectionsDialog open onClose={vi.fn()} />);
    const row = await screen.findByRole('region', { name: 'CRM' });

    expect(within(row).getByText(/can't be set up here/)).toBeTruthy();
    expect(within(row).queryByLabelText('Key for CRM')).toBeNull();
    expect(within(row).queryByRole('button')).toBeNull();
  });
});
