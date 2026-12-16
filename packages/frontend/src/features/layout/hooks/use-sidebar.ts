import { useLocalStore } from "@/context/local-state";
import { setDrawerOpen, useLayoutStore } from "../layout-store";
import { useIsCompact } from "./use-is-compact";

/** The sidebar's state. On phone-sized screens the sidebar is a drawer over
 * the content: the content always takes the full width, and collapsing or
 * expanding the sidebar closes or opens the drawer instead of the saved
 * desktop setting. */
export const useSidebar = () => {
  const isCompact = useIsCompact();
  const width = useLocalStore((state) => state.sidebarWidth);
  const setWidth = useLocalStore((state) => state.setSidebarWidth);
  const isCollapsed = useLocalStore((state) => state.isSidebarCollapsed);
  const setCollapsed = useLocalStore((state) => state.setSidebarCollapsed);
  const isDrawerOpen = useLayoutStore((state) => state.isDrawerOpen);
  return {
    width,
    setWidth,
    isCompact,
    /** Whether the content takes the space the sidebar would. */
    isSidebarCollapsed: isCompact || isCollapsed,
    /** Whether the sidebar is on screen. */
    isSidebarShown: isCompact ? isDrawerOpen : !isCollapsed,
    setSidebarCollapsed: (collapsed: boolean) =>
      isCompact ? setDrawerOpen(!collapsed) : setCollapsed(collapsed),
  };
};
