/**
 * Full-page skeleton that matches app layout (sidebar + main content).
 * Use as route-level pendingComponent or wrap lazy sections in Suspense with this.
 */

import { Box, Skeleton, useTheme } from '@mui/material';

import { RAIL_WIDTH } from '@/ui/layout/SidebarRail';

import { useSidebar } from '@/shared/ui/mui-compat/sidebar';

export function PageSkeleton() {
  const theme = useTheme();
  const s = theme.spacing;
  // Match the real shell: on a phone the thread list is a closed drawer, and
  // on a desktop the user may have collapsed it to its rail.
  const { isMobile, leftOpen } = useSidebar();
  const showSidebar = !isMobile;

  return (
    <Box
      sx={{
        display: 'flex',
        height: '100dvh',
        width: '100vw',
        overflow: 'hidden',
      }}
    >
      {/* Sidebar strip */}
      <Box
        sx={{
          display: showSidebar ? 'flex' : 'none',
          // 300px, the real sidebar's SIDEBAR_WIDTH in mui-compat/sidebar.tsx.
          width: leftOpen ? s(37.5) : RAIL_WIDTH,
          alignItems: leftOpen ? 'stretch' : 'center',
          flexShrink: 0,
          borderRight: 1,
          borderColor: 'divider',
          p: 2,
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <Skeleton variant="circular" width={s(4)} height={s(4)} />
        <Skeleton
          variant="rectangular"
          height={s(4.5)}
          sx={{ borderRadius: 1 }}
        />
        <Box sx={{ flex: 1 }} />
        <Skeleton
          variant="rectangular"
          height={s(3)}
          sx={{ borderRadius: 1 }}
        />
        <Skeleton
          variant="rectangular"
          height={s(3)}
          sx={{ borderRadius: 1 }}
        />
      </Box>
      {/* Main content */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box
          sx={{
            height: s(7),
            borderBottom: 1,
            borderColor: 'divider',
            display: 'flex',
            alignItems: 'center',
            px: 2,
          }}
        >
          <Skeleton variant="text" width={s(15)} />
          <Box sx={{ flex: 1 }} />
          <Skeleton variant="circular" width={s(4)} height={s(4)} />
        </Box>
        <Box
          sx={{
            flex: 1,
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <Skeleton
            variant="rectangular"
            height={s(10)}
            sx={{ borderRadius: 1 }}
          />
          <Skeleton
            variant="rectangular"
            height={s(10)}
            sx={{ borderRadius: 1 }}
          />
          <Skeleton
            variant="rectangular"
            height={s(15)}
            sx={{ borderRadius: 1 }}
          />
        </Box>
      </Box>
    </Box>
  );
}
