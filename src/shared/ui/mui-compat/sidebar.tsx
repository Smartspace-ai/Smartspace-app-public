import { Slot } from '@radix-ui/react-slot';
import { PanelLeft } from 'lucide-react';
import {
  ComponentProps,
  createContext,
  CSSProperties,
  ElementRef,
  forwardRef,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useIsMobile } from '@/shared/hooks/useIsMobile';
import { Button } from '@/shared/ui/mui-compat/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/shared/ui/mui-compat/sheet';
import { TooltipProvider } from '@/shared/ui/mui-compat/tooltip';
import { cn } from '@/shared/utils/utils';

const SIDEBAR_COOKIE_NAME = 'sidebar';
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
const SIDEBAR_KEYBOARD_SHORTCUT = 'k';
const SIDEBAR_WIDTH = '300px';
const SIDEBAR_WIDTH_MOBILE = '90vw'; // Use viewport width for mobile
const SIDEBAR_WIDTH_ICON = '48px';
const MOBILE_BREAKPOINT = 1100; // md breakpoint

// Context types and implementation
type SidebarContext = {
  state: 'expanded' | 'collapsed';
  leftOpen: boolean;
  rightOpen: boolean;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  openMobileLeft: boolean;
  openMobileRight: boolean;
  setOpenMobileLeft: (open: boolean) => void;
  setOpenMobileRight: (open: boolean) => void;
  isMobile: boolean;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
};

const SidebarContext = createContext<SidebarContext | null>(null);

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return context;
}

const SidebarProvider = forwardRef<
  HTMLDivElement,
  ComponentProps<'div'> & {
    defaultLeftOpen?: boolean;
    defaultRightOpen?: boolean;
    leftOpen?: boolean;
    rightOpen?: boolean;
    onLeftOpenChange?: (open: boolean) => void;
    onRightOpenChange?: (open: boolean) => void;
  }
>(
  (
    {
      defaultLeftOpen = true,
      defaultRightOpen = false,
      leftOpen: leftOpenProp,
      rightOpen: rightOpenProp,
      onLeftOpenChange: setLeftOpenProp,
      onRightOpenChange: setRightOpenProp,
      className,
      style,
      children,
      ...props
    },
    ref
  ) => {
    const isMobile = useIsMobile();
    const [openMobileLeft, setOpenMobileLeft] = useState(false);
    const [openMobileRight, setOpenMobileRight] = useState(false);

    const [_leftOpen, _setLeftOpen] = useState(defaultLeftOpen);
    const [_rightOpen, _setRightOpen] = useState(defaultRightOpen);

    const leftOpen = leftOpenProp ?? _leftOpen;
    const rightOpen = rightOpenProp ?? _rightOpen;

    // Auto-collapse sidebars on mobile
    useEffect(() => {
      if (isMobile) {
        if (leftOpen) _setLeftOpen(false);
        if (rightOpen) _setRightOpen(false);
      }
    }, [isMobile, leftOpen, rightOpen]);

    const setLeftOpen = useCallback(
      (value: boolean | ((value: boolean) => boolean)) => {
        const openState = typeof value === 'function' ? value(leftOpen) : value;
        if (setLeftOpenProp) {
          setLeftOpenProp(openState);
        } else {
          _setLeftOpen(openState);
        }
        document.cookie = `${SIDEBAR_COOKIE_NAME}_left=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
        // URL syncing removed per request
      },
      [setLeftOpenProp, leftOpen]
    );

    const setRightOpen = useCallback(
      (value: boolean | ((value: boolean) => boolean)) => {
        const openState =
          typeof value === 'function' ? value(rightOpen) : value;
        if (setRightOpenProp) {
          setRightOpenProp(openState);
        } else {
          _setRightOpen(openState);
        }
        document.cookie = `${SIDEBAR_COOKIE_NAME}_right=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
        // URL syncing removed per request
      },
      [setRightOpenProp, rightOpen]
    );

    const toggleLeftSidebar = useCallback(() => {
      if (isMobile) {
        setOpenMobileLeft((prev) => !prev);
      } else {
        setLeftOpen((prev) => !prev);
      }
    }, [isMobile, setLeftOpen]);

    const toggleRightSidebar = useCallback(() => {
      if (isMobile) {
        setOpenMobileRight((prev) => !prev);
      } else {
        setRightOpen((prev) => !prev);
      }
    }, [isMobile, setRightOpen]);

    // React to *crossing* the mobile breakpoint, not to every resize event.
    //
    // This used to re-apply the defaults on each resize, which overwrote what
    // the reader had chosen: a panel they had just closed sprang back open (or,
    // with the default the other way round, one they had opened snapped shut) on
    // any width change — including the one a phone fires when the keyboard
    // appears. Remembering which side of the breakpoint we were on means the
    // defaults are only restored on the way back from mobile.
    const wasMobileRef = useRef<boolean | null>(null);
    useEffect(() => {
      const handleResize = () => {
        const isNowMobile = window.innerWidth < MOBILE_BREAKPOINT;
        if (isNowMobile === wasMobileRef.current) return;
        wasMobileRef.current = isNowMobile;

        if (isNowMobile) {
          // Collapse on mobile
          _setLeftOpen(false);
          _setRightOpen(false);
        } else {
          _setLeftOpen(defaultLeftOpen);
          _setRightOpen(defaultRightOpen);
          // setting this only if not mobile, otherwise resize on mobile happens when keyboard is opened
          setOpenMobileLeft(false);
          setOpenMobileRight(false);
        }
      };

      handleResize(); // Call on load
      window.addEventListener('resize', handleResize);
      // The listener used to be registered inside a `setTimeout`, so this
      // cleanup belonged to the timeout callback and never ran.
      return () => window.removeEventListener('resize', handleResize);
    }, [defaultLeftOpen, defaultRightOpen]);

    // On mobile, adjust sheet height to the visible viewport to avoid pushing content
    useEffect(() => {
      if (!isMobile) return;
      const vv = window.visualViewport;
      if (!vv) return;
      const update = () => {
        // Useful for mobile layouts (esp. on-screen keyboard); consumers can use var(--ss-viewport-height)
        document.documentElement.style.setProperty(
          '--ss-viewport-height',
          `${vv.height}px`
        );
      };
      update();
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
      return () => {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
        try {
          document.documentElement.style.removeProperty('--ss-viewport-height');
        } catch {
          /* ignore */
        }
      };
    }, [isMobile, openMobileLeft, openMobileRight]);

    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.metaKey || event.ctrlKey) {
          if (event.key === SIDEBAR_KEYBOARD_SHORTCUT) {
            event.preventDefault();
            toggleLeftSidebar();
          } else if (event.key === 'n') {
            event.preventDefault();
            toggleRightSidebar();
          }
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [toggleLeftSidebar, toggleRightSidebar]);

    // URL-based initialization removed per request

    const state = leftOpen || rightOpen ? 'expanded' : 'collapsed';

    const contextValue = useMemo<SidebarContext>(
      () => ({
        state,
        leftOpen,
        rightOpen,
        setLeftOpen,
        setRightOpen,
        openMobileLeft,
        openMobileRight,
        setOpenMobileLeft,
        setOpenMobileRight,
        isMobile,
        toggleLeftSidebar,
        toggleRightSidebar,
      }),
      [
        state,
        leftOpen,
        rightOpen,
        setLeftOpen,
        setRightOpen,
        openMobileLeft,
        openMobileRight,
        setOpenMobileLeft,
        setOpenMobileRight,
        isMobile,
        toggleLeftSidebar,
        toggleRightSidebar,
      ]
    );

    return (
      <SidebarContext.Provider value={contextValue}>
        <TooltipProvider delayDuration={0}>
          <div
            style={
              {
                '--sidebar-width': SIDEBAR_WIDTH,
                '--sidebar-width-mobile': SIDEBAR_WIDTH_MOBILE,
                '--sidebar-width-icon': SIDEBAR_WIDTH_ICON,
                ...style,
              } as CSSProperties
            }
            className={cn(
              'group/sidebar-wrapper flex min-h-svh w-full has-[[data-variant=inset]]:bg-sidebar',
              className
            )}
            ref={ref}
            {...props}
          >
            {children}
          </div>
        </TooltipProvider>
      </SidebarContext.Provider>
    );
  }
);
SidebarProvider.displayName = 'SidebarProvider';

const Sidebar = forwardRef<
  HTMLDivElement,
  ComponentProps<'div'> & {
    side?: 'left' | 'right';
    variant?: 'sidebar' | 'floating' | 'inset';
    collapsible?: 'offcanvas' | 'icon' | 'none';
    /** Desktop open width (any CSS length). Defaults to SIDEBAR_WIDTH. */
    width?: string;
    /** Desktop closed width. Defaults to 0: the sidebar goes entirely. */
    collapsedWidth?: string;
  }
>(
  (
    {
      className,
      side = 'left',
      variant = 'sidebar',
      collapsible = 'offcanvas',
      width = SIDEBAR_WIDTH,
      collapsedWidth = '0px',
      children,
      ...props
    },
    ref
  ) => {
    const {
      isMobile,
      leftOpen,
      rightOpen,
      openMobileLeft,
      openMobileRight,
      setOpenMobileLeft,
      setOpenMobileRight,
    } = useSidebar();

    const isOpen = side === 'left' ? leftOpen : rightOpen;
    const openMobile = side === 'left' ? openMobileLeft : openMobileRight;
    const setOpenMobile =
      side === 'left' ? setOpenMobileLeft : setOpenMobileRight;

    // For non-collapsible sidebars
    if (collapsible === 'none') {
      return (
        <div
          className={cn(
            'flex h-full w-[--sidebar-width] flex-col bg-sidebar text-sidebar-foreground',
            className
          )}
          ref={ref}
          {...props}
        >
          {children}
        </div>
      );
    }

    // Mobile view uses Sheet component
    if (isMobile) {
      return (
        <Sheet open={openMobile} onOpenChange={setOpenMobile}>
          <SheetContent
            side={side}
            hideClose
            open={openMobile}
            onOpenChange={setOpenMobile}
            style={{ width: SIDEBAR_WIDTH_MOBILE }}
            onOpenAutoFocus={(e: React.SyntheticEvent) => e.preventDefault()}
            className="p-0 bg-sidebar text-sidebar-foreground"
          >
            <SheetHeader>
              <SheetTitle className="sr-only">
                {side === 'left' ? 'Left sidebar' : 'Right sidebar'}
              </SheetTitle>
            </SheetHeader>
            <div className="flex h-full w-full flex-col min-h-0">
              {children}
            </div>
          </SheetContent>
        </Sheet>
      );
    }

    // Desktop view: in-flow flex column whose width animates between
    // `width` (open) and `collapsedWidth` (closed; 0 by default). Inner
    // panel keeps a fixed width so content stays put while the wrapper
    // clips it via overflow:hidden. Avoids the fragile fixed-position + spacer +
    // group-data selector trick that previously didn't reflect state
    // changes when the chat-ui package CSS was loaded alongside the
    // consumer's Tailwind output.
    const desktopWidth = isOpen ? width : collapsedWidth;
    return (
      <div
        ref={ref}
        data-state={isOpen ? 'expanded' : 'collapsed'}
        data-collapsible={!isOpen ? collapsible : ''}
        data-variant={variant}
        data-side={side}
        data-sidebar="root"
        // `relative` is load-bearing, not decoration. While collapsed this
        // wrapper is narrower than its panel and relies on `overflow-hidden`
        // to clip the fixed-width panel inside it — but on a statically
        // positioned box that clip doesn't stop the panel counting towards the
        // *document's* scrollable width, so closing the sidebar gave the page a
        // 272px horizontal scrollbar. Positioning the wrapper makes the clip authoritative.
        className="relative block shrink-0 self-stretch overflow-hidden text-sidebar-foreground transition-[width] duration-300 ease-in-out"
        style={{ width: desktopWidth }}
      >
        <div
          data-sidebar="sidebar"
          className={cn(
            'flex h-full flex-col bg-sidebar',
            side === 'left' ? 'border-r' : 'border-l',
            className
          )}
          style={{ width }}
          {...props}
        >
          {children}
        </div>
      </div>
    );
  }
);
Sidebar.displayName = 'Sidebar';

const SidebarHeader = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('flex flex-col gap-2 p-2', className)}
        {...props}
      />
    );
  }
);
SidebarHeader.displayName = 'SidebarHeader';

const SidebarContent = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'flex flex-1 flex-col gap-2 overflow-auto p-2',
          className
        )}
        {...props}
      />
    );
  }
);
SidebarContent.displayName = 'SidebarContent';

const SidebarGroup = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('flex flex-col gap-1', className)}
        {...props}
      />
    );
  }
);
SidebarGroup.displayName = 'SidebarGroup';

const SidebarGroupLabel = forwardRef<
  HTMLDivElement,
  ComponentProps<'div'> & { asChild?: boolean }
>(({ className, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'div';
  return (
    <Comp
      ref={ref}
      className={cn(
        'px-2 text-xs font-medium text-muted-foreground',
        className
      )}
      {...props}
    />
  );
});
SidebarGroupLabel.displayName = 'SidebarGroupLabel';

const SidebarGroupContent = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return <div ref={ref} className={cn('space-y-1', className)} {...props} />;
  }
);
SidebarGroupContent.displayName = 'SidebarGroupContent';

const SidebarMenu = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('flex flex-col gap-1', className)}
        {...props}
      />
    );
  }
);
SidebarMenu.displayName = 'SidebarMenu';

const SidebarMenuItem = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('relative flex items-center', className)}
        {...props}
      />
    );
  }
);
SidebarMenuItem.displayName = 'SidebarMenuItem';

const SidebarMenuButton = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'> & {
    isActive?: boolean;
    asChild?: boolean;
  }
>(({ className, isActive, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      ref={ref}
      data-active={isActive}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
        isActive && 'bg-accent font-medium',
        className
      )}
      {...props}
    />
  );
});
SidebarMenuButton.displayName = 'SidebarMenuButton';

const SidebarMenuAction = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'> & {
    showOnHover?: boolean;
  }
>(({ className, showOnHover, ...props }, ref) => {
  return (
    <button
      ref={ref}
      className={cn(
        'absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-accent-foreground focus-visible:opacity-100 group-hover:opacity-100',
        showOnHover && 'opacity-0 group-hover:opacity-100',
        className
      )}
      {...props}
    />
  );
});
SidebarMenuAction.displayName = 'SidebarMenuAction';

const SidebarMenuBadge = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'absolute right-2 top-1/2 flex h-5 min-w-[1.25rem] -translate-y-1/2 items-center justify-center rounded-md bg-primary px-1 text-xs font-medium text-primary-foreground',
          className
        )}
        {...props}
      />
    );
  }
);
SidebarMenuBadge.displayName = 'SidebarMenuBadge';

const SidebarMenuSub = forwardRef<HTMLUListElement, ComponentProps<'ul'>>(
  ({ className, ...props }, ref) => {
    return (
      <ul
        ref={ref}
        className={cn('ml-4 flex flex-col gap-1 border-l pl-2', className)}
        {...props}
      />
    );
  }
);
SidebarMenuSub.displayName = 'SidebarMenuSub';

const SidebarMenuSubItem = forwardRef<HTMLLIElement, ComponentProps<'li'>>(
  ({ className, ...props }, ref) => {
    return (
      <li
        ref={ref}
        className={cn('relative flex items-center', className)}
        {...props}
      />
    );
  }
);
SidebarMenuSubItem.displayName = 'SidebarMenuSubItem';

const SidebarMenuSubButton = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'> & {
    isActive?: boolean;
    asChild?: boolean;
  }
>(({ className, isActive, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      ref={ref}
      data-active={isActive}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
        isActive && 'bg-accent font-medium',
        className
      )}
      {...props}
    />
  );
});
SidebarMenuSubButton.displayName = 'SidebarMenuSubButton';

const SidebarInset = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div ref={ref} className={cn('flex flex-1', className)} {...props} />
    );
  }
);
SidebarInset.displayName = 'SidebarInset';

const SidebarTrigger = forwardRef<
  ElementRef<typeof Button>,
  ComponentProps<typeof Button> & {
    side?: 'left' | 'right';
    icon?: ReactNode;
  }
>(({ className, onClick, side = 'left', icon, ...props }, ref) => {
  const { toggleLeftSidebar, toggleRightSidebar } = useSidebar();

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    side === 'left' ? toggleLeftSidebar() : toggleRightSidebar();
  };

  return (
    <Button
      ref={ref}
      data-sidebar="trigger"
      data-side={side}
      variant="ghost"
      size="icon"
      className={cn('h-7 w-7', className)}
      onClick={handleClick}
      {...props}
    >
      {icon ? (
        icon
      ) : (
        <PanelLeft
          className={cn('h-4 w-4', side === 'right' && 'rotate-180')}
        />
      )}
      <span className="sr-only">Toggle {side} Sidebar</span>
    </Button>
  );
});
SidebarTrigger.displayName = 'SidebarTrigger';

const SidebarRail = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'> & {
    'data-side'?: 'left' | 'right';
  }
>(({ className, ...props }, ref) => {
  const { toggleLeftSidebar, toggleRightSidebar } = useSidebar();
  const side = (props['data-side'] as 'left' | 'right' | undefined) || 'left';

  const handleClick = () => {
    side === 'left' ? toggleLeftSidebar() : toggleRightSidebar();
  };

  return (
    <button
      ref={ref}
      onClick={handleClick}
      className={cn(
        'absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 cursor-ew-resize transition-all ease-linear after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] hover:after:bg-border group-data-[side=left]:-right-4 group-data-[side=right]:left-0 sm:flex',
        className
      )}
      {...props}
    />
  );
});
SidebarRail.displayName = 'SidebarRail';

const SidebarSeparator = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('h-px w-full bg-border', className)}
        {...props}
      />
    );
  }
);
SidebarSeparator.displayName = 'SidebarSeparator';

const SidebarFooter = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  ({ className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn('flex flex-col gap-2 p-2', className)}
        {...props}
      />
    );
  }
);
SidebarFooter.displayName = 'SidebarFooter';

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
};
