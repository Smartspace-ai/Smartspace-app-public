// src/ui/layout/SidebarRail.tsx
import { PanelLeft } from 'lucide-react';

import { useRouteIds } from '@/platform/routing/RouteIdsProvider';

import { useTeams } from '@/app/providers';

import { useThreadItemVm } from '@/ui/threads/ThreadItem.vm';
import { useThreadsListVm } from '@/ui/threads/ThreadsList.vm';

import { CircleInitials } from '@/shared/components/circle-initials';
import { SidebarTrigger, useSidebar } from '@/shared/ui/mui-compat/sidebar';
import { getAvatarColour } from '@/shared/utils/avatarColour';
import { getInitials } from '@/shared/utils/initials';

import type { MessageThread } from '@smartspace/chat-ui';
import { useWorkspace } from '@smartspace/chat-ui';

/** The rail's width; the sidebar narrows to it when closed. */
export const RAIL_WIDTH = '4rem';

/**
 * What the left sidebar narrows to when closed on desktop: the logo mark, the
 * toggle that opens it again, the workspace, and its threads as avatars. The
 * workspace opens the full sidebar, where it can be switched; a thread opens.
 */
export default function SidebarRail() {
  const { isInTeams } = useTeams();
  const { workspaceId, threadId } = useRouteIds();
  const { data: workspace } = useWorkspace(workspaceId);
  const { threads } = useThreadsListVm({ workspaceId });
  const { setLeftOpen } = useSidebar();
  const workspaceName = workspace?.name ?? '';

  return (
    // Rendered inside the sidebar, which supplies the dark surface. The panel
    // behind keeps its full width and is clipped, so the rail draws its own edge.
    <nav
      aria-label="Collapsed sidebar"
      style={{ width: RAIL_WIDTH }}
      className="ss-sidebar__rail flex h-full shrink-0 flex-col items-center gap-5 border-r border-border py-5"
    >
      {/* Teams shows its own app identity, so the mark stays out there. */}
      {!isInTeams && (
        <span className="ss-logo flex items-start font-bold leading-none text-sidebar-foreground">
          <span className="text-2xl">S</span>
          <span className="text-[0.625rem]">.ai</span>
        </span>
      )}

      <SidebarTrigger
        side="left"
        icon={<PanelLeft className="h-4 w-4" />}
        className="h-8 w-8 shrink-0 rounded-full p-0 text-sidebar-foreground/70 hover:bg-white/10 hover:text-sidebar-foreground"
      />

      {workspaceName && (
        <button
          type="button"
          title={workspaceName}
          aria-label={`Workspace ${workspaceName}: open the sidebar`}
          onClick={() => setLeftOpen(true)}
          className="shrink-0 rounded-full"
        >
          <CircleInitials
            className="h-8 w-8 text-[0.625rem] shadow-none"
            text={workspaceName}
            colored
          />
        </button>
      )}

      {/* `py-1`: the scroll box clips the active thread's ring without it. */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-1">
        {threads.map((thread) => (
          <RailThread
            key={thread.id}
            thread={thread}
            isActive={thread.id === threadId}
          />
        ))}
      </div>
    </nav>
  );
}

function RailThread({
  thread,
  isActive,
}: {
  thread: MessageThread;
  isActive: boolean;
}) {
  // The full list's row model, so a thread opens the same way from either.
  const { goToThread } = useThreadItemVm({ thread });
  return (
    <button
      type="button"
      title={thread.name}
      aria-label={thread.name}
      aria-current={isActive ? 'page' : undefined}
      onClick={goToThread}
      className={`chat-thread-avatar shrink-0 text-white ${
        isActive ? 'ring-2 ring-primary' : 'opacity-80 hover:opacity-100'
      }`}
      style={{ backgroundColor: getAvatarColour(thread.name).backgroundColor }}
    >
      {getInitials(thread.name)}
    </button>
  );
}
