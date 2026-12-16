import {
  IconLayoutSidebar,
  IconSearch,
  IconSettings,
  IconX,
} from "@tabler/icons-react";
import type React from "react";
import { useTranslation } from "react-i18next";
import { HeaderbarButton } from "@/components/headerbar-button";
import { Button } from "@/components/ui/button";
import { TextTooltip } from "@/components/ui/tooltip";
import { useSidebar } from "@/features/layout/hooks/use-sidebar";
import { useLayoutStore } from "@/features/layout/layout-store";
import { cn } from "@/lib/utils";
import { ChatDialogs } from "../chat/components/chat-dialogs";
import { FlatNoteList } from "../note/components/flat-note-list";
import { TrashWidget } from "../note/components/trash";
import { showSearch } from "../search/search-state";
import SettingsDialog from "../settings/settings-dialog";
import { UndoBar } from "../undo/components/undo-bar";
import AppMenu from "./app-menu";
import { CreateChatButton } from "./create-chat-button";
import { CreatePageButton } from "./create-page-button";
import { SidebarNavigation } from "./navigation";
import { WorkspaceSwitcher } from "./workspace-switcher";

export type SidebarProps = React.HTMLAttributes<HTMLDivElement> & {};

export function Sidebar(props: SidebarProps) {
  const { width, setSidebarCollapsed, isSidebarShown, isCompact } =
    useSidebar();
  // the system may draw its window buttons over our header on the left
  const insetLeft = useLayoutStore((s) =>
    s.wco.visible ? s.wco.insetLeft : 0,
  );
  const { t } = useTranslation();
  return (
    <div
      data-testid="container-sidebar"
      inert={isCompact && !isSidebarShown}
      className={cn(
        "bg-background h-full flex flex-col shrink-0",
        !isCompact && !isSidebarShown && "hidden",
        // on phones it slides in over the content, clear of the system bars
        isCompact &&
          "drawer fixed inset-y-0 left-0 z-50 w-[min(85vw,320px)] h-auto shadow-xl transition-transform duration-200 ease-out",
        isCompact && !isSidebarShown && "-translate-x-full shadow-none",
        props.className,
      )}
      style={isCompact ? undefined : { width: `${width}px` }}
    >
      <div
        className="titlebar w-full h-12 bg-background shrink-0 flex [&>button]:shrink-0 p-2 items-center gap-1"
        style={{ paddingLeft: Math.max(insetLeft, 8) }}
      >
        <AppMenu />
        <div className="grow titlebar spacer"></div>
        <TextTooltip text={t("sidebar.button.search")}>
          <HeaderbarButton
            data-testid="button-search"
            aria-label={t("sidebar.button.search")}
            onClick={() => showSearch()}
          >
            <IconSearch width={18} height={18} />
          </HeaderbarButton>
        </TextTooltip>
        <TextTooltip text={t("sidebar.button.hideSidebar")}>
          <HeaderbarButton
            data-testid="button-collapse-sidebar"
            onClick={() => setSidebarCollapsed(true)}
            aria-label={t("sidebar.button.hideSidebar")}
          >
            {isCompact ? (
              <IconX width={20} height={20} />
            ) : (
              <IconLayoutSidebar width={18} height={18} />
            )}
          </HeaderbarButton>
        </TextTooltip>
      </div>
      <div
        style={{ boxShadow: "0px 2px 12px var(--background)" }}
        className="flex flex-col z-1 px-2 pb-2 bg-background"
      >
        <CreateChatButton />
        <CreatePageButton />
        <SidebarNavigation />
      </div>
      <FlatNoteList />
      <ChatDialogs />
      <div
        style={{ boxShadow: "0px -2px 12px var(--background)" }}
        className="p-2 pb-2 gap-1 grid grid-cols-[1fr_auto] z-1 bg-background"
      >
        <UndoBar className="col-span-2" />
        <TrashWidget />
        <WorkspaceSwitcher />
        <SettingsDialog>
          <Button
            variant="ghost"
            className="w-8 h-8 text-muted-foreground opacity-75 hover:opacity-100"
          >
            <IconSettings size={18} />
          </Button>
        </SettingsDialog>
      </div>
    </div>
  );
}
