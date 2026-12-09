import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SidebarProvider,
  SidebarTrigger,
} from '@/shared/ui/mui-compat/sidebar';

import {
  createFakeChatService,
  renderWithChat,
} from '@/test/chatProviderHarness';
import { makeThreadSummary, makeThreadsResponse } from '@/test/factories';
import { server } from '@/test/mocks/server';
import type { Workspace } from '@smartspace/chat-ui';

const WORKSPACE_ID = '980ec9fd-273a-4692-bb89-1cef7230a4b9';
const OPEN_THREAD_ID = '69441647-2a3e-45ad-ab61-af59a4e95929';
const OTHER_THREAD_ID = '1b2d3e4f-5a60-4c30-9c6f-9f2c7b415d8e';

const navigate = vi.fn();
let isMobile = false;

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/shared/hooks/useIsMobile', () => ({ useIsMobile: () => isMobile }));
vi.mock('@/platform/routing/RouteIdsProvider', () => ({
  useRouteIds: () => ({ workspaceId: WORKSPACE_ID, threadId: OPEN_THREAD_ID }),
}));
vi.mock('@/app/providers', () => ({ useTeams: () => ({ isInTeams: false }) }));
// The open sidebar's lists have their own specs; the switcher only marks it open.
vi.mock('@/ui/workspaces/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: () => <div>full sidebar</div>,
}));
vi.mock('@/ui/threads/ThreadsList', () => ({ default: () => null }));
vi.mock('@/ui/threads/NewThreadButton', () => ({ default: () => null }));

const { default: SidebarLeft } = await import('@/ui/layout/SidebarLeft');

const render = (opts: { open: boolean; externalToggle?: boolean }) =>
  renderWithChat(
    <SidebarProvider defaultLeftOpen={opts.open}>
      {opts.externalToggle && <SidebarTrigger side="left" />}
      <SidebarLeft />
    </SidebarProvider>,
    {
      workspaceId: WORKSPACE_ID,
      threadId: OPEN_THREAD_ID,
      service: createFakeChatService({
        fetchWorkspace: async () =>
          ({ id: WORKSPACE_ID, name: 'Finance Team' } as Workspace),
      }),
    }
  );

const rail = () =>
  screen.queryByRole('navigation', { name: 'Collapsed sidebar' });
const toggle = () =>
  screen.getByRole('button', { name: 'Toggle left Sidebar' });

describe('SidebarLeft collapsed to its rail', () => {
  beforeEach(() => {
    navigate.mockClear();
    isMobile = false;
    // jsdom's 1024px is under the provider's own mobile breakpoint, which
    // would close the sidebar on load whatever `defaultLeftOpen` says.
    window.innerWidth = 1280;
    server.use(
      http.get('*/workspaces/:workspaceId/messagethreads', () =>
        HttpResponse.json(
          makeThreadsResponse([
            makeThreadSummary({
              id: OTHER_THREAD_ID,
              name: 'Budget review',
              workSpaceId: WORKSPACE_ID,
            }),
            makeThreadSummary({
              id: OPEN_THREAD_ID,
              name: 'Quarterly report',
              workSpaceId: WORKSPACE_ID,
            }),
          ])
        )
      )
    );
  });

  it('shows the threads as avatars, the open one marked current', async () => {
    render({ open: false });

    const open = await screen.findByRole('button', {
      name: 'Quarterly report',
    });
    expect(rail()).not.toBeNull();
    expect(screen.queryByText('full sidebar')).toBeNull();
    expect(open.getAttribute('aria-current')).toBe('page');
    expect(
      screen
        .getByRole('button', { name: 'Budget review' })
        .getAttribute('aria-current')
    ).toBeNull();
  });

  it('opens a thread from its avatar', async () => {
    render({ open: false });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Budget review' })
    );

    expect(navigate).toHaveBeenCalledWith({
      to: '/workspace/$workspaceId/thread/$threadId',
      params: { workspaceId: WORKSPACE_ID, threadId: OTHER_THREAD_ID },
    });
  });

  it('opens the full sidebar from the workspace', async () => {
    render({ open: false });

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Workspace Finance Team: open the sidebar',
      })
    );

    expect(rail()).toBeNull();
    expect(screen.getByText('full sidebar')).not.toBeNull();
  });

  it('collapses and reopens from the toggle, which keeps focus', () => {
    render({ open: true });

    toggle().focus();
    fireEvent.click(toggle());
    expect(rail()).not.toBeNull();
    expect(document.activeElement).toBe(toggle());

    fireEvent.click(toggle());
    expect(rail()).toBeNull();
    expect(screen.getByText('full sidebar')).not.toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('opens the full sidebar as a sheet on mobile, never the rail', () => {
    isMobile = true;
    window.innerWidth = 390;
    render({ open: false, externalToggle: true });

    fireEvent.click(toggle());

    expect(screen.getByText('full sidebar')).not.toBeNull();
    expect(rail()).toBeNull();
  });
});
