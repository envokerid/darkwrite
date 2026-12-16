import { nanoid } from "nanoid";
import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import ThemeHandler from "@/components/theme-handler";
import { Toaster } from "@/components/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "@/features/sidebar";
import { useShortcuts } from "@/features/ui/hooks/use-shortcuts";
import { cn } from "@/lib/utils";
import { AppMenuHandler } from "../app-menu/app-menu-handler";
import { NativeContextMenuProvider } from "../context-menu/native-context-menu";
import { EditorCenterView } from "../editor/components/center-view";
import { EditorContext } from "../editor/store/editor-context";
import NavigationHelper from "../navigation/navigation-helper";
import MoveNoteDialog from "../note/components/move-note-dialog";
import { useNoteFromURL } from "../note/hooks/use-note-from-url";
import SearchDialog from "../search/search-dialog";
import { ClearTrashDialog } from "../trash/components/clear-trash-dialog";
import { useSidebar } from "./hooks/use-sidebar";
import { useClampedSidebarWidth } from "./hooks/use-sidebar-width-range";
import { useWindowControlsOverlay } from "./hooks/use-window-controls-overlay";
import { setDrawerOpen } from "./layout-store";
import SidebarResizeHandle from "./sidebar-resize-handle";
import { Titlebar } from "./titlebar";

export function Layout() {
  const noteId = useNoteFromURL() ?? "";
  const instanceId = useRef(nanoid()).current;
  const { isSidebarCollapsed, isCompact, isSidebarShown } = useSidebar();
  const location = useLocation();

  // on phones, opening a note or a chat from the drawer reveals it
  useEffect(() => setDrawerOpen(false), [location.key]);

  useShortcuts();
  useWindowControlsOverlay();
  useClampedSidebarWidth();
  return (
    <EditorContext.Provider value={{ noteId, instanceId }}>
      <div
        className={cn(
          "flex w-full h-full bg-background overflow-hidden [--slide-distance:32px]",
          isSidebarCollapsed && "bg-(--dw-editor-background)",
        )}
      >
        <TooltipProvider>
          <ThemeHandler />
          <NativeContextMenuProvider />
          <AppMenuHandler />
          <NavigationHelper />
          {isCompact && isSidebarShown && (
            <div
              aria-hidden
              data-testid="drawer-backdrop"
              className="fixed inset-0 z-40 bg-black/50 animate-in fade-in-0"
              onClick={() => setDrawerOpen(false)}
            />
          )}
          <Sidebar></Sidebar>
          <SidebarResizeHandle />
          <div className="h-full flex flex-col grow flex-1 overflow-hidden">
            <Titlebar></Titlebar>
            <div
              className={cn(
                "bg-view-1 h-full overflow-x-hidden scroll-smooth scroll-view transition-[margin] duration-150 border-border/25 ml-0 mb-1.5 mr-1.5 z-1 rounded-md rounded-br-sm border",
                isSidebarCollapsed && "m-0 rounded-none border-0",
              )}
            >
              <SearchDialog />
              <MoveNoteDialog />
              <ClearTrashDialog />
              <EditorCenterView />
              <Outlet />
            </div>
          </div>
        </TooltipProvider>
      </div>
      <Toaster />
    </EditorContext.Provider>
  );
}
