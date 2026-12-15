import { GENERAL_CHAT_GROUP_ID } from "@darkwrite/common";
import { MessageSquare, MessagesSquare } from "lucide-react";
import { memo } from "react";
import { ArchiveItem } from "@/components/archive-item";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { navigateToChatThread } from "../lib/chat-navigation";
import { reportChatError } from "../lib/report-chat-error";
import {
  deleteChatGroup,
  deleteChatThread,
  restoreChatGroup,
  restoreChatThread,
} from "../store/chat.thunk";
import {
  type ArchivedChatEntry,
  selectChatGroupById,
  selectChatThreadById,
  selectThreadsOfGroup,
} from "../store/chat-selectors";

const ArchivedGroupItem = memo(function ({ id }: { id: string }) {
  const dispatch = useAppDispatch();
  const group = useAppSelector((state) => selectChatGroupById(state, id));
  const firstThread = useAppSelector((state) =>
    selectThreadsOfGroup(state, id).at(0),
  );
  if (!group) return null;
  return (
    <ArchiveItem
      icon={<MessagesSquare className="size-4" />}
      title={group.title}
      onOpen={() => firstThread && navigateToChatThread(id, firstThread.id)}
      onRestore={() => reportChatError(dispatch(restoreChatGroup(id)))}
      onDelete={() => dispatch(deleteChatGroup(id))}
    />
  );
});

const ArchivedThreadItem = memo(function ({ id }: { id: string }) {
  const dispatch = useAppDispatch();
  const thread = useAppSelector((state) => selectChatThreadById(state, id));
  const group = useAppSelector((state) =>
    thread ? selectChatGroupById(state, thread.groupId) : undefined,
  );
  if (!thread) return null;
  return (
    <ArchiveItem
      icon={<MessageSquare className="size-4" />}
      title={
        <>
          {thread.title}
          {group && group.id !== GENERAL_CHAT_GROUP_ID && (
            <span className="text-muted-foreground"> · {group.title}</span>
          )}
        </>
      }
      onOpen={() => navigateToChatThread(thread.groupId, id)}
      onRestore={() => reportChatError(dispatch(restoreChatThread(id)))}
      onDelete={() => dispatch(deleteChatThread(id))}
    />
  );
});

/** An archived chat group or thread in the sidebar's Archived list. */
export function ArchivedChatItem({ entry }: { entry: ArchivedChatEntry }) {
  return entry.type === "chatGroup" ? (
    <ArchivedGroupItem id={entry.id} />
  ) : (
    <ArchivedThreadItem id={entry.id} />
  );
}
