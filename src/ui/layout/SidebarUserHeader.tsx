// src/ui/layout/SidebarUserHeader.tsx
import { PanelLeft } from 'lucide-react';

import { useTeams } from '@/app/providers';

import { SidebarTrigger } from '@/shared/ui/mui-compat/sidebar';

import { Logo } from '@/assets/logo';

/**
 * Brand row at the top of the left sidebar: the wordmark, and the toggle that
 * collapses the sidebar to its rail (`SidebarRail`), which has the toggle back.
 *
 * The account menu used to live here beside the logo; the design moves it into
 * the chat header (see `ui/header/chat-header.tsx`).
 */
export default function SidebarUserHeader() {
  const { isInTeams } = useTeams();

  return (
    // Plain div rather than `SidebarHeader`: its default `p-2` is emitted by
    // both stylesheets in play and beats the padding passed here.
    <div className="flex items-center gap-3 px-5 pt-5 pb-4">
      {/* Teams shows its own app identity, so the wordmark stays out there. */}
      {!isInTeams && (
        // Scale by width, not height — the wordmark is wider than the sidebar
        // at its natural size, and an over-constrained <svg> crops rather than
        // shrinks. `ss-logo` lets the sidebar's stylesheet knock it back to white.
        // `max-w` pins it so it can't balloon inside the wider overlay sheet on
        // mobile.
        <Logo className="ss-logo h-auto max-h-7 w-full min-w-0 max-w-[180px]" />
      )}
      <SidebarTrigger
        side="left"
        icon={<PanelLeft className="h-4 w-4" />}
        className="ml-auto h-8 w-8 shrink-0 rounded-full p-0 text-sidebar-foreground/70 hover:bg-white/10 hover:text-sidebar-foreground"
      />
    </div>
  );
}
