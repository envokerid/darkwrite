import { GENERAL_CHAT_GROUP_ID } from "@darkwrite/common";
import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/features/store/types";
import {
  selectChatExpandedGroupIds,
  selectThreadsByGroup,
  selectUnarchivedChatGroups,
} from "./chat-selectors";

/** Rows the chat section adds to the sidebar list, below all notes. */
export type ChatTreeItem =
  | { type: "chatsSpacer"; id: string }
  | { type: "chatsHeading"; id: string }
  | { type: "chatsEmpty"; id: string }
  | { type: "groupsHeading"; id: string }
  | { type: "chatGroup"; id: string; active: boolean; expanded: boolean }
  | { type: "chatThread"; id: string; groupId: string; nested: boolean }
  | { type: "chatNewThread"; id: string; groupId: string };

export const CHAT_TREE_TYPES = new Set<string>([
  "chatsSpacer",
  "chatsHeading",
  "chatsEmpty",
  "groupsHeading",
  "chatGroup",
  "chatThread",
  "chatNewThread",
]);

export const isChatTreeItem = (item: { type: string }): item is ChatTreeItem =>
  CHAT_TREE_TYPES.has(item.type);

/** The Chats header lists the General group's threads flat, and is always
 * open. Below it, each group under Groups shows its threads while it is
 * expanded, independently of the others. A "New chat" row closes each
 * group's tree, so its connector is the only L-shaped one. Archived groups
 * and threads stay out; they are listed under Archived at the bottom of the
 * sidebar. */
export const selectChatSidebarTree = createSelector(
  [
    selectUnarchivedChatGroups,
    selectThreadsByGroup,
    selectChatExpandedGroupIds,
    (_: RootState, activeGroupId: string | null) => activeGroupId,
  ],
  (groups, threadsByGroup, expandedGroupIds, activeGroupId): ChatTreeItem[] => {
    const unarchived = (groupId: string) =>
      (threadsByGroup[groupId] ?? []).filter((thread) => !thread.archivedAt);

    const items: ChatTreeItem[] = [
      { type: "chatsSpacer", id: "chats-spacer" },
      { type: "chatsHeading", id: "chats-heading" },
    ];
    const general = unarchived(GENERAL_CHAT_GROUP_ID);
    if (general.length === 0)
      items.push({ type: "chatsEmpty", id: "chats-empty" });
    for (const thread of general)
      items.push({
        type: "chatThread",
        id: thread.id,
        groupId: GENERAL_CHAT_GROUP_ID,
        nested: false,
      });

    items.push(
      { type: "chatsSpacer", id: "groups-spacer" },
      { type: "groupsHeading", id: "groups-heading" },
    );
    for (const group of groups) {
      const active = group.id === activeGroupId;
      const expanded = expandedGroupIds.includes(group.id);
      items.push({ type: "chatGroup", id: group.id, active, expanded });
      if (!expanded) continue;
      for (const thread of unarchived(group.id))
        items.push({
          type: "chatThread",
          id: thread.id,
          groupId: group.id,
          nested: true,
        });
      items.push({
        type: "chatNewThread",
        id: `new-thread-${group.id}`,
        groupId: group.id,
      });
    }
    return items;
  },
);
