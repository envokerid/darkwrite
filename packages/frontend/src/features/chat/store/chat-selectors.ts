import {
  type ChatThread,
  GENERAL_CHAT_GROUP_ID,
  Rank,
} from "@darkwrite/common";
import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/features/store/types";
import { chatGroupAdapter, chatThreadAdapter } from "./chat-slice";

export const {
  selectAll: selectAllChatGroups,
  selectById: selectChatGroupById,
  selectEntities: selectChatGroupEntities,
} = chatGroupAdapter.getSelectors((state: RootState) => state.chat.groups);

export const {
  selectAll: selectAllChatThreads,
  selectById: selectChatThreadById,
} = chatThreadAdapter.getSelectors((state: RootState) => state.chat.threads);

export const selectChatAgentProfiles = (state: RootState) =>
  state.chat.agentProfiles;

export const selectChatExpandedGroupIds = (state: RootState) =>
  state.chat.expandedGroupIds;

export const selectChatGroupsOpen = (state: RootState) => state.chat.groupsOpen;

export const selectChatDialog = (state: RootState) => state.chat.dialog;

export const selectChatSession = (state: RootState, threadId: string) =>
  state.chat.sessions[threadId];

export const selectChatAgentCatalog = (state: RootState) =>
  state.chat.agentCatalog;

/** The groups the user made, in sidebar order. The General group is left
 * out: its threads are listed under the Chats header instead. */
export const selectSortedChatGroups = createSelector(
  [selectAllChatGroups],
  (groups) =>
    groups
      .filter((group) => group.id !== GENERAL_CHAT_GROUP_ID)
      .sort((a, b) => Rank.sorter(a.orderHint, b.orderHint)),
);

/** Groups the sidebar lists under Groups, in sidebar order. */
export const selectUnarchivedChatGroups = createSelector(
  [selectSortedChatGroups],
  (groups) => groups.filter((group) => !group.archivedAt),
);

const byArchival = (
  a: { archivedAt: string | null },
  b: { archivedAt: string | null },
) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? "");

/** Archived groups, most recently archived first. */
export const selectArchivedChatGroups = createSelector(
  [selectAllChatGroups],
  (groups) => groups.filter((group) => group.archivedAt).sort(byArchival),
);

/** Threads archived on their own, most recently archived first. Threads of
 * an archived group come back with their group, so they are left out. */
export const selectArchivedChatThreads = createSelector(
  [selectAllChatThreads, selectChatGroupEntities],
  (threads, groups) =>
    threads
      .filter((t) => t.archivedAt && !groups[t.groupId]?.archivedAt)
      .sort(byArchival),
);

export type ArchivedChatEntry = {
  type: "chatGroup" | "chatThread";
  id: string;
};

/** Archived groups, then threads archived on their own, whose title matches
 * the query. */
export const selectArchivedChatEntries = createSelector(
  [
    selectArchivedChatGroups,
    selectArchivedChatThreads,
    (_: RootState, query: string) => query.toLowerCase(),
  ],
  (groups, threads, query): ArchivedChatEntry[] => {
    const matches = (item: { title: string }) =>
      item.title.toLowerCase().includes(query);
    return [
      ...groups
        .filter(matches)
        .map((g) => ({ type: "chatGroup" as const, id: g.id })),
      ...threads
        .filter(matches)
        .map((t) => ({ type: "chatThread" as const, id: t.id })),
    ];
  },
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
