import { IconLayoutSidebar, IconMenu2 } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { HeaderbarButton } from "@/components/headerbar-button";
import { TextTooltip } from "@/components/ui/tooltip";
import { useLocalStore } from "@/context/local-state";
import { useSidebar } from "@/features/layout/hooks/use-sidebar";
import { useNoteFromURL } from "@/features/note/hooks/use-note-from-url";
import { ServerStatus } from "@/features/server/components/server-status";
import { cn } from "@/lib/utils";
import { useLayoutStore } from "./layout-store";
import { HistoryNavigation } from "./navigation";
import NoteDropdown from "./note-dropdown";
import PageTitle from "./page-title";
import Toolbar from "./toolbar";
import TrafficLightsPlaceholder from "./traffic-lights-placeholder";

export function Titlebar() {
  const { isSidebarCollapsed, isCompact, setSidebarCollapsed } = useSidebar();
  const sidebarWidth = useLocalStore((s) => s.sidebarWidth);
  const wco = useLayoutStore((s) => s.wco);
  const { t } = useTranslation();
  const expandCallback = () => setSidebarCollapsed(false);
  const noteId = useNoteFromURL();
  const overlayStyle = wco.visible
    ? {
        width: isSidebarCollapsed ? wco.right : wco.right - (sidebarWidth + 1),
        paddingLeft: isSidebarCollapsed ? wco.insetLeft + 8 : undefined,
      }
    : undefined;
  return (
    <div
      style={overlayStyle}
      className={cn(
        "titlebar h-12 bg-background shrink-0 flex [&>div]:shrink-0 p-2 justify-start gap-2 items-center",
        // phones: the title gives way to the buttons
        isCompact && "gap-1 [&>div]:shrink [&>div]:min-w-0",
        isSidebarCollapsed && "bg-view-1",
        isSidebarCollapsed &&
          noteId &&
          "bg-(--dw-editor-background) text-(--dw-editor-foreground)",
      )}
    >
      <TrafficLightsPlaceholder />
      <TextTooltip text={t("sidebar.button.showSidebar")}>
        <HeaderbarButton
          data-testid="button-expand-sidebar"
          className={cn(!isSidebarCollapsed && "hidden")}
          onClick={expandCallback}
          aria-label={t("sidebar.button.showSidebar")}
        >
          {isCompact ? (
            <IconMenu2 size={20} />
          ) : (
            <IconLayoutSidebar size={18} />
          )}
        </HeaderbarButton>
      </TextTooltip>
      <HistoryNavigation compact={isCompact} />
      {noteId ? <NoteDropdown id={noteId} /> : <PageTitle />}
      <div className="grow"></div>
      <ServerStatus />
      {noteId && <Toolbar noteId={noteId} />}
    </div>
  );
}
