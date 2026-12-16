import { GENERAL_CHAT_GROUP_ID } from "@darkwrite/common";
import {
  Archive,
  ChevronRight,
  FolderPlus,
  MessageSquare,
  MessagesSquare,
  Plus,
} from "lucide-react";
import type React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TextTooltip } from "@/components/ui/tooltip";
import {
  beginDrag,
  DragType,
  extractChatThreadIdFromDragData,
  isDragging,
} from "@/features/dnd/datatransfer";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { hasFinePointer } from "@/lib/pointer";
import { cn } from "@/lib/utils";
import { useNewChat } from "../hooks/use-new-chat";
import { type ChatRoute, navigateToChatThread } from "../lib/chat-navigation";
import { reportChatError } from "../lib/report-chat-error";
import {
  archiveChatGroup,
  archiveChatThread,
  createChatGroup,
  createChatThread,
  moveChatThread,
  setChatGroupsOpen,
} from "../store/chat.thunk";
import {
  selectChatGroupById,
  selectChatThreadById,
} from "../store/chat-selectors";
import type { ChatTreeItem } from "../store/chat-sidebar-selectors";
import { chatActions } from "../store/chat-slice";

const rowClass =
  "group flex h-full w-full min-w-0 items-center gap-2 rounded-md p-1.5 " +
  "text-sm select-none hover:hover-default active:pushdown-99% " +
  "focus:outline-0 focus-visible:active-default " +
  "has-[[data-state=open]]:hover-default";

// Hidden until the row is hovered; an open menu keeps its trigger visible.
const rowButtonClass =
  "hidden size-5 shrink-0 items-center justify-center rounded-[6px] " +
  "group-hover:flex hover:bg-secondary/50 data-[state=open]:flex";

// A row a dragged chat hovers over, to show which group it lands in.
const dropTargetClass = "hover-default ring-1 ring-foreground/15";

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/** Makes an element take chats dragged from the sidebar, moving them to the
 * group. Drags of anything else pass through. */
function useChatDrop(groupId: string) {
  const dispatch = useAppDispatch();
  const [over, setOver] = useState(false);
  const accepts = (event: React.DragEvent<HTMLElement>) =>
    isDragging(event, DragType.ChatThread);
  return {
    over,
    props: {
      onDragOver: (event: React.DragEvent<HTMLElement>) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: (event: React.DragEvent<HTMLElement>) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        setOver(false);
      },
      onDrop: (event: React.DragEvent<HTMLElement>) => {
        if (!accepts(event)) return;
        event.preventDefault();
        setOver(false);
        const threadId = extractChatThreadIdFromDragData(event);
        if (threadId)
          reportChatError(dispatch(moveChatThread(threadId, groupId)));
      },
    },
  };
}

/** Hides a row's group or thread from the sidebar. Shown on hover. */
function ArchiveButton({ onArchive }: { onArchive: () => void }) {
  const { t } = useTranslation();
  return (
    <TextTooltip text={t("sidebar.chats.archive")}>
      <button
        aria-label={t("sidebar.chats.archive")}
        onClick={(event) => {
          stop(event);
          onArchive();
        }}
        className={rowButtonClass}
      >
        <Archive className="size-4" />
      </button>
    </TextTooltip>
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

/** A section title of the chat area, with a create button on hover. A
 * heading given `onToggle` folds its section, like the Notes heading. */
function SectionHeading({
  label,
  actionLabel,
  actionIcon,
  onAction,
  dropGroupId,
  expanded,
  onToggle,
}: {
  label: string;
  actionLabel: string;
  actionIcon: React.ReactNode;
  onAction: () => void;
  /** The group chats dropped on the heading move to. */
  dropGroupId?: string;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const drop = useChatDrop(dropGroupId ?? "");
  return (
    <div
      {...(dropGroupId ? drop.props : {})}
      {...(onToggle && { tabIndex: 0, onClick: onToggle })}
      className={cn(
        "group flex w-full items-center gap-2 rounded-md p-1.5 pl-2 text-sm select-none opacity-75 transition-opacity duration-75 hover:opacity-100",
        onToggle && "hover:hover-default active:pushdown-98%",
        drop.over && dropTargetClass,
      )}
    >
      <span>{label}</span>
      {onToggle && (
        <ChevronRight
          className={cn(
            "size-4 transition-transform duration-100",
            expanded && "rotate-90",
          )}
        />
      )}
      <span className="grow" />
      <TextTooltip text={actionLabel}>
        <button
          aria-label={actionLabel}
          onClick={(event) => {
            stop(event);
            onAction();
          }}
          className={rowButtonClass}
        >
          {actionIcon}
        </button>
      </TextTooltip>
    </div>
  );
}

function ChatsHeading() {
  const { t } = useTranslation();
  const newChat = useNewChat();
  return (
    <SectionHeading
      label={t("sidebar.title.chats")}
      actionLabel={t("sidebar.chats.newChat")}
      actionIcon={<Plus className="size-4" />}
      onAction={newChat}
      dropGroupId={GENERAL_CHAT_GROUP_ID}
    />
  );
}

function GroupsHeading({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return (
    <SectionHeading
      expanded={expanded}
      onToggle={() => dispatch(setChatGroupsOpen(!expanded))}
      label={t("sidebar.title.groups")}
      actionLabel={t("sidebar.chats.newGroup")}
      actionIcon={<FolderPlus className="size-4" />}
      onAction={() =>
        reportChatError(dispatch(createChatGroup(t("chat.group.defaultTitle"))))
      }
    />
  );
}

function ChatsEmpty() {
  const { t } = useTranslation();
  const newChat = useNewChat();
  const drop = useChatDrop(GENERAL_CHAT_GROUP_ID);
  return (
    <div
      tabIndex={0}
      onClick={newChat}
      {...drop.props}
      className={cn(
        rowClass,
        "pl-2 opacity-50 hover:opacity-100",
        drop.over && dropTargetClass,
      )}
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
  const drop = useChatDrop(id);
  if (!group) return null;

  return (
    <div
      tabIndex={0}
      onClick={() => dispatch(chatActions.toggleGroup(id))}
      {...drop.props}
      className={cn(rowClass, drop.over && dropTargetClass)}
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
          active ? "font-medium" : "opacity-75 group-hover:opacity-100",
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
      <ArchiveButton
        onArchive={() => reportChatError(dispatch(archiveChatGroup(id)))}
      />
    </div>
  );
}

/** A chat. Threads of a group hang off the group's tree line; threads of
 * the General group sit flat under the Chats header. Either can be dragged
 * onto another group. */
function ChatThreadRow({
  id,
  groupId,
  nested,
  active,
}: {
  id: string;
  groupId: string;
  nested: boolean;
  active: boolean;
}) {
  const dispatch = useAppDispatch();
  const thread = useAppSelector((state) => selectChatThreadById(state, id));
  const drop = useChatDrop(groupId);
  if (!thread) return null;

  const row = (
    <div
      tabIndex={0}
      draggable={hasFinePointer()}
      onDragStart={(event) =>
        beginDrag({ type: DragType.ChatThread, threadId: id }, event, "move")
      }
      onClick={() => navigateToChatThread(groupId, id)}
      {...drop.props}
      className={cn(
        rowClass,
        !nested && "pl-2",
        active && "active-default",
        drop.over && dropTargetClass,
      )}
    >
      {!nested && <MessageSquare className="size-4 shrink-0 opacity-75" />}
      <span
        className={cn(
          "grow truncate",
          !active && "opacity-75 group-hover:opacity-100",
        )}
      >
        {thread.title}
      </span>
      <ArchiveButton
        onArchive={() => reportChatError(dispatch(archiveChatThread(id)))}
      />
    </div>
  );
  if (!nested) return row;
  return (
    <div className="relative h-full pl-6">
      <TreeLine last={false} />
      {row}
    </div>
  );
}

function ChatNewThreadRow({ groupId }: { groupId: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const drop = useChatDrop(groupId);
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
        {...drop.props}
        className={cn(
          rowClass,
          "opacity-50 hover:opacity-100",
          drop.over && dropTargetClass,
        )}
      >
        <Plus className="size-4 shrink-0" />
        <span className="truncate">{t("sidebar.chats.newThread")}</span>
      </div>
    </div>
  );
}

/** One row of the chat area that sits below all notes in the sidebar. */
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
      return <ChatsHeading />;
    case "chatsEmpty":
      return <ChatsEmpty />;
    case "groupsHeading":
      return <GroupsHeading expanded={item.expanded} />;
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
          nested={item.nested}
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
