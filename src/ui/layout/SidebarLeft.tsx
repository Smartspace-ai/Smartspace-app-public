// src/ui/layout/SidebarLeft.tsx
import { ComponentProps, useEffect, useRef } from 'react';

import { useTeams } from '@/app/providers';

import NewThreadButton from '@/ui/threads/NewThreadButton';
import ThreadsList from '@/ui/threads/ThreadsList';
import { WorkspaceSwitcher } from '@/ui/workspaces/WorkspaceSwitcher';

import { Sidebar, useSidebar } from '@/shared/ui/mui-compat/sidebar';

import SidebarRail, { RAIL_WIDTH } from './SidebarRail';
import SidebarUserHeader, { SidebarCollapseToggle } from './SidebarUserHeader';

export default function SidebarLeft(props: ComponentProps<typeof Sidebar>) {
  const { leftOpen, isMobile } = useSidebar();
  const { isInTeams } = useTeams();
  // Closed on desktop, the sidebar narrows to its rail rather than going. One
  // element narrows, so the chat beside it slides with it instead of jumping.
  const showFull = isMobile || leftOpen;

  // The toggle just pressed unmounts with the view it sat in, dropping focus
  // to the page. Hand it to the toggle now shown, so keyboard users keep
  // their place.
  const rootRef = useRef<HTMLDivElement>(null);
  const shownFull = useRef(showFull);
  useEffect(() => {
    if (shownFull.current === showFull) return;
    shownFull.current = showFull;
    if (document.activeElement !== document.body) return;
    rootRef.current
      ?.querySelector<HTMLElement>('[data-sidebar="trigger"]')
      ?.focus();
  }, [showFull]);

  return (
    // `chat-sidebar` owns the sidebar's whole look: it is always the dark navy
    // surface with the ambient glow and grid texture, independent of the active
    // light/dark theme, and it re-points the shadcn tokens for its subtree.
    //
    // `border-border` is load-bearing. A bare `border-r` falls back to
    // Tailwind's default grey, which drew a light hairline down the dark
    // sidebar in both themes; naming the token picks up its own dark `--border`.
    <Sidebar
      ref={rootRef}
      side="left"
      collapsedWidth={RAIL_WIDTH}
      className="ss-sidebar__left chat-sidebar border-r border-border"
      {...props}
    >
      {showFull ? (
        <>
          {/* Teams shows its own app identity, so there is no wordmark row
              there; the toggle sits beside the workspace switcher instead. */}
          {isInTeams ? (
            <div className="pt-5">
              <WorkspaceSwitcher action={<SidebarCollapseToggle />} />
            </div>
          ) : (
            <>
              <SidebarUserHeader />
              <WorkspaceSwitcher />
            </>
          )}

          {/* Plain divs rather than `SidebarContent` / `SidebarFooter`: their
              default `p-2` / `gap-2` are emitted by both stylesheets in play
              and beat the padding passed via `className`. */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ThreadsList />
          </div>

          <div className="shrink-0 p-4">
            <NewThreadButton />
          </div>
        </>
      ) : (
        <SidebarRail />
      )}
    </Sidebar>
  );
}
