import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/features/store/types";
import {
  selectChatCollapsedGroupId,
  selectChatsSectionOpen,
  selectSortedChatGroups,
  selectThreadsByGroup,
} from "./chat-selectors";

/** Rows the chat section adds to the sidebar list, below all notes. */
export type ChatTreeItem =
  | { type: "chatsSpacer"; id: string }
  | { type: "chatsHeading"; id: string; expanded: boolean }
  | { type: "chatsEmpty"; id: string }
  | { type: "chatGroup"; id: string; active: boolean; expanded: boolean }
  | { type: "chatThread"; id: string; groupId: string }
  | { type: "chatNewThread"; id: string; groupId: string };

export const CHAT_TREE_TYPES = new Set<string>([
  "chatsSpacer",
  "chatsHeading",
  "chatsEmpty",
  "chatGroup",
  "chatThread",
  "chatNewThread",
]);

export const isChatTreeItem = (item: { type: string }): item is ChatTreeItem =>
  CHAT_TREE_TYPES.has(item.type);

/** Like AnythingLLM, only the active group shows its threads, unless they
 * are folded away. A "New thread" row closes each tree, so its connector is
 * the only L-shaped one. */
export const selectChatSidebarTree = createSelector(
  [
    selectChatsSectionOpen,
    selectSortedChatGroups,
    selectThreadsByGroup,
    selectChatCollapsedGroupId,
    (_: RootState, activeGroupId: string | null) => activeGroupId,
  ],
  (
    open,
    groups,
    threadsByGroup,
    collapsedGroupId,
    activeGroupId,
  ): ChatTreeItem[] => {
    const items: ChatTreeItem[] = [
      { type: "chatsSpacer", id: "chats-spacer" },
      { type: "chatsHeading", id: "chats-heading", expanded: open },
    ];
    if (!open) return items;
    if (groups.length === 0) {
      items.push({ type: "chatsEmpty", id: "chats-empty" });
      return items;
    }
    for (const group of groups) {
      const active = group.id === activeGroupId;
      const expanded = active && group.id !== collapsedGroupId;
      items.push({ type: "chatGroup", id: group.id, active, expanded });
      if (!expanded) continue;
      for (const thread of threadsByGroup[group.id] ?? [])
        items.push({ type: "chatThread", id: thread.id, groupId: group.id });
      items.push({
        type: "chatNewThread",
        id: `new-thread-${group.id}`,
        groupId: group.id,
      });
    }
    return items;
  },
);
