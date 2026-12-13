import {
  ChevronRight,
  Ellipsis,
  MessagesSquare,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import type React from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui";
import { TextTooltip } from "@/components/ui/tooltip";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { cn } from "@/lib/utils";
import { type ChatRoute, navigateToChatThread } from "../lib/chat-navigation";
import { reportChatError } from "../lib/report-chat-error";
import {
  createChatGroup,
  createChatThread,
  setChatsSectionOpen,
  toggleChatGroup,
} from "../store/chat.thunk";
import {
  selectChatGroupById,
  selectChatThreadById,
} from "../store/chat-selectors";
import type { ChatTreeItem } from "../store/chat-sidebar-selectors";
import { type ChatDialog, chatActions } from "../store/chat-slice";

const rowClass =
  "group flex h-full w-full min-w-0 items-center gap-2 rounded-md p-1.5 " +
  "text-sm select-none hover:hover-default active:pushdown-99% " +
  "focus:outline-0 focus-visible:active-default " +
  "has-[[data-state=open]]:hover-default";

// Hidden until the row is hovered; an open menu keeps its trigger visible.
const rowButtonClass =
  "hidden size-5 shrink-0 items-center justify-center rounded-[6px] " +
  "group-hover:flex hover:bg-secondary/50 data-[state=open]:flex";

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

function useNewChat() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return () => {
    dispatch(setChatsSectionOpen(true));
    reportChatError(
      dispatch(
        createChatGroup(
          t("chat.group.defaultTitle"),
          t("chat.thread.defaultTitle"),
        ),
      ),
    );
  };
}

type MenuEntry = {
  label: string;
  icon: React.ReactNode;
  dialog: ChatDialog;
  destructive?: boolean;
};

function RowMenu({ label, entries }: { label: string; entries: MenuEntry[] }) {
  const dispatch = useAppDispatch();
  return (
    // Non-modal, so closing it never leaves pointer events off when the
    // chosen entry opens a dialog.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button aria-label={label} onClick={stop} className={rowButtonClass}>
          <Ellipsis className="size-4" />
        </button>
      </DropdownMenuTrigger>
      {/* React events bubble through portals; keep them off the row. */}
      <DropdownMenuContent align="start" onClick={stop} onKeyDown={stop}>
        {entries.map((entry) => (
          <DropdownMenuItem
            key={entry.dialog.kind}
            variant={entry.destructive ? "destructive" : "default"}
            onSelect={() => dispatch(chatActions.openDialog(entry.dialog))}
          >
            {entry.icon}
            {entry.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The vertical guide of a group's thread list, with a curved branch into
 * the row. The last row ends the guide at its branch. */
function TreeLine({ last }: { last: boolean }) {
  return (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-4 h-1/2 w-2 rounded-bl-md border-b border-l border-border"
      />
      {!last && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 bottom-0 left-4 border-l border-border"
        />
      )}
    </>
  );
}

function ChatsHeading({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const newChat = useNewChat();
  return (
    <div
      tabIndex={0}
      onClick={() => dispatch(setChatsSectionOpen(!expanded))}
      className="group flex w-full items-center gap-2 rounded-md p-1.5 pl-2 text-sm select-none opacity-75 transition-opacity duration-75 hover:opacity-100 hover:hover-default active:pushdown-98%"
    >
      <span>{t("sidebar.title.chats")}</span>
      <ChevronRight
        className={cn(
          "size-4 transition-transform duration-100",
          expanded && "rotate-90",
        )}
      />
      <span className="grow" />
      <TextTooltip text={t("sidebar.chats.newChat")}>
        <button
          aria-label={t("sidebar.chats.newChat")}
          onClick={(event) => {
            stop(event);
            newChat();
          }}
          className={rowButtonClass}
        >
          <Plus className="size-4" />
        </button>
      </TextTooltip>
    </div>
  );
}

function ChatsEmpty() {
  const { t } = useTranslation();
  const newChat = useNewChat();
  return (
    <div
      tabIndex={0}
      onClick={newChat}
      className={cn(rowClass, "pl-2 opacity-50 hover:opacity-100")}
    >
      <Plus className="size-4" />
      <span>{t("sidebar.chats.startChat")}</span>
    </div>
  );
}

function ChatGroupRow({
  id,
  active,
  expanded,
}: {
  id: string;
  active: boolean;
  expanded: boolean;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const group = useAppSelector((state) => selectChatGroupById(state, id));
  if (!group) return null;

  return (
    <div
      tabIndex={0}
      onClick={() =>
        reportChatError(
          dispatch(
            toggleChatGroup({
              groupId: id,
              active,
              expanded,
              newThreadTitle: t("chat.thread.defaultTitle"),
            }),
          ),
        )
      }
      className={rowClass}
    >
      {/* The icon turns into a fold chevron on hover, like note rows. */}
      <span className="flex size-5 shrink-0 items-center justify-center">
        <ChevronRight
          className={cn(
            "hidden size-4 transition-transform duration-100",
            "group-hover:block",
            expanded && "rotate-90",
          )}
        />
        <MessagesSquare className="size-4 group-hover:hidden" />
      </span>
      <span
        className={cn(
          "grow truncate",
          expanded ? "font-medium" : "opacity-75 group-hover:opacity-100",
        )}
      >
        {group.title}
      </span>
      <TextTooltip text={t("sidebar.chats.newThread")}>
        <button
          aria-label={t("sidebar.chats.newThread")}
          onClick={(event) => {
            stop(event);
            reportChatError(
              dispatch(createChatThread(id, t("chat.thread.defaultTitle"))),
            );
          }}
          className={rowButtonClass}
        >
          <Plus className="size-4" />
        </button>
      </TextTooltip>
      <RowMenu
        label={t("sidebar.chats.options")}
        entries={[
          {
            label: t("chat.group.settings"),
            icon: <Settings2 />,
            dialog: { kind: "groupSettings", id },
          },
          {
            label: t("sidebar.chats.rename"),
            icon: <Pencil />,
            dialog: { kind: "renameGroup", id },
          },
          {
            label: t("sidebar.chats.delete"),
            icon: <Trash2 />,
            dialog: { kind: "deleteGroup", id },
            destructive: true,
          },
        ]}
      />
    </div>
  );
}

function ChatThreadRow({
  id,
  groupId,
  active,
}: {
  id: string;
  groupId: string;
  active: boolean;
}) {
  const { t } = useTranslation();
  const thread = useAppSelector((state) => selectChatThreadById(state, id));
  if (!thread) return null;

  return (
    <div className="relative h-full pl-6">
      <TreeLine last={false} />
      <div
        tabIndex={0}
        onClick={() => navigateToChatThread(groupId, id)}
        className={cn(rowClass, active && "active-default")}
      >
        <span
          className={cn(
            "grow truncate",
            !active && "opacity-75 group-hover:opacity-100",
          )}
        >
          {thread.title}
        </span>
        <RowMenu
          label={t("sidebar.chats.options")}
          entries={[
            {
              label: t("sidebar.chats.rename"),
              icon: <Pencil />,
              dialog: { kind: "renameThread", id },
            },
            {
              label: t("sidebar.chats.delete"),
              icon: <Trash2 />,
              dialog: { kind: "deleteThread", id },
              destructive: true,
            },
          ]}
        />
      </div>
    </div>
  );
}

function ChatNewThreadRow({ groupId }: { groupId: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return (
    <div className="relative h-full pl-6">
      <TreeLine last />
      <div
        tabIndex={0}
        onClick={() =>
          reportChatError(
            dispatch(createChatThread(groupId, t("chat.thread.defaultTitle"))),
          )
        }
        className={cn(rowClass, "opacity-50 hover:opacity-100")}
      >
        <Plus className="size-4 shrink-0" />
        <span className="truncate">{t("sidebar.chats.newThread")}</span>
      </div>
    </div>
  );
}

/** One row of the Chats section that sits below all notes in the sidebar. */
export function ChatSidebarRow({
  item,
  route,
}: {
  item: ChatTreeItem;
  route: ChatRoute | null;
}) {
  switch (item.type) {
    case "chatsSpacer":
      return <div className="h-2" />;
    case "chatsHeading":
      return <ChatsHeading expanded={item.expanded} />;
    case "chatsEmpty":
      return <ChatsEmpty />;
    case "chatGroup":
      return (
        <ChatGroupRow
          id={item.id}
          active={item.active}
          expanded={item.expanded}
        />
      );
    case "chatThread":
      return (
        <ChatThreadRow
          id={item.id}
          groupId={item.groupId}
          active={route?.threadId === item.id}
        />
      );
    case "chatNewThread":
      return <ChatNewThreadRow groupId={item.groupId} />;
  }
}

/** Sidebar row heights; the virtualized list needs them up front. */
export const chatRowHeight = (item: ChatTreeItem) =>
  item.type === "chatsSpacer" ? 8 : 32;
