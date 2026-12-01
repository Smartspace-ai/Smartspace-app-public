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
import { describe, expect, it, vi } from 'vitest';

import { YourConnectionsDialog } from '@/ui/connections/YourConnectionsDialog';

import { server } from '@/test/mocks/server';

const crm = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'CRM',
  kind: 'mcp',
  hasValue: false,
  modifiedAt: null,
};
const docs = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Docs',
  kind: 'mcp',
  hasValue: true,
  modifiedAt: '2026-11-30T09:00:00.000Z',
};

function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (node: ReactElement) => (
    <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
  );
  const result = rtlRender(wrap(ui));
  return { rerender: (next: ReactElement) => result.rerender(wrap(next)) };
}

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
});
