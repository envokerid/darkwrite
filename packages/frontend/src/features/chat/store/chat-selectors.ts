import { type ChatThread, Rank } from "@darkwrite/common";
import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/features/store/types";
import { chatGroupAdapter, chatThreadAdapter } from "./chat-slice";

export const {
  selectAll: selectAllChatGroups,
  selectById: selectChatGroupById,
} = chatGroupAdapter.getSelectors((state: RootState) => state.chat.groups);

export const {
  selectAll: selectAllChatThreads,
  selectById: selectChatThreadById,
} = chatThreadAdapter.getSelectors((state: RootState) => state.chat.threads);

export const selectChatAgentProfiles = (state: RootState) =>
  state.chat.agentProfiles;

export const selectChatsSectionOpen = (state: RootState) =>
  state.chat.sectionOpen;

export const selectChatExpandedGroupIds = (state: RootState) =>
  state.chat.expandedGroupIds;

export const selectChatDialog = (state: RootState) => state.chat.dialog;

export const selectChatSession = (state: RootState, threadId: string) =>
  state.chat.sessions[threadId];

export const selectChatAgentCatalog = (state: RootState) =>
  state.chat.agentCatalog;

export const selectSortedChatGroups = createSelector(
  [selectAllChatGroups],
  (groups) => groups.toSorted((a, b) => Rank.sorter(a.orderHint, b.orderHint)),
);

const byCreation = (a: ChatThread, b: ChatThread) =>
  a.createdAt.localeCompare(b.createdAt);

/** Threads of every group, oldest first, like AnythingLLM lists them. */
export const selectThreadsByGroup = createSelector(
  [selectAllChatThreads],
  (threads) => {
    const byGroup: Record<string, ChatThread[]> = {};
    for (const thread of threads) {
      byGroup[thread.groupId] ??= [];
      byGroup[thread.groupId].push(thread);
    }
    for (const list of Object.values(byGroup)) list.sort(byCreation);
    return byGroup;
  },
);

const NO_THREADS: ChatThread[] = [];

export const selectThreadsOfGroup = (state: RootState, groupId: string) =>
  selectThreadsByGroup(state)[groupId] ?? NO_THREADS;
