import {
  type ChatAgentProfile,
  type ChatConfigValue,
  ChatGroup,
  type ChatGroupPatch,
  ChatThread,
  type ChatThreadPatch,
  type DwResultAsync,
  dwErrAsync,
  Rank,
} from "@darkwrite/common";
import { okAsync } from "neverthrow";
import { DarkwriteAPIClient } from "@/api/api-client";
import { navigateHome } from "@/features/navigation/navigator";
import type { AppDispatch, AppGetState } from "@/features/store/types";
import {
  getChatRouteFromPath,
  navigateToChatThread,
} from "../lib/chat-navigation";
import { disposeThreadChat } from "../lib/chat-registry";
import {
  selectChatAgentProfiles,
  selectChatGroupById,
  selectChatThreadById,
  selectSortedChatGroups,
  selectThreadsOfGroup,
} from "./chat-selectors";
import {
  chatActions,
  readChatsSectionOpen,
  writeChatsSectionOpen,
} from "./chat-slice";

const now = () => new Date().toISOString();

export const loadChats = () => (dispatch: AppDispatch) => {
  dispatch(chatActions.setSectionOpen(readChatsSectionOpen()));
  return DarkwriteAPIClient.chat
    .getAll()
    .andTee((list) => dispatch(chatActions.setAll(list)))
    .andThen(() => DarkwriteAPIClient.chat.getAgentProfiles())
    .andTee((profiles) => dispatch(chatActions.setAgentProfiles(profiles)));
};

export const setChatsSectionOpen =
  (open: boolean) => (dispatch: AppDispatch) => {
    writeChatsSectionOpen(open);
    dispatch(chatActions.setSectionOpen(open));
  };

/** Creates a group with its first thread and opens it. */
export const createChatGroup =
  (title: string, firstThreadTitle: string) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const state = getState();
    const profiles = selectChatAgentProfiles(state);
    const agentProfileId = profiles[0]?.id;
    if (!agentProfileId) return dwErrAsync("No chat agent is configured.");

    const last = selectSortedChatGroups(state).at(-1);
    const group = ChatGroup.new({
      title,
      agentProfileId,
      orderHint: last
        ? new Rank(last.orderHint).next().get()
        : Rank.default().get(),
    });
    const thread = ChatThread.new({
      groupId: group.id,
      title: firstThreadTitle,
    });

    dispatch(chatActions.upsertGroup(group));
    dispatch(chatActions.upsertThreads([thread]));
    return DarkwriteAPIClient.chat
      .createGroup(group, thread)
      .andTee(() => navigateToChatThread(group.id, thread.id))
      .map(() => group)
      .orTee(() => dispatch(chatActions.removeGroup(group.id)));
  };

export const updateChatGroup =
  (patch: Omit<ChatGroupPatch, "modifiedAt">) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const previous = selectChatGroupById(getState(), patch.id);
    if (!previous) return dwErrAsync("Chat not found.");
    const full: ChatGroupPatch = { ...patch, modifiedAt: now() };
    dispatch(chatActions.patchGroup(full));
    return DarkwriteAPIClient.chat
      .updateGroup(full)
      .orTee(() => dispatch(chatActions.upsertGroup(previous)));
  };

export const deleteChatGroup =
  (id: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const state = getState();
    const group = selectChatGroupById(state, id);
    if (!group) return dwErrAsync("Chat not found.");
    const threads = selectThreadsOfGroup(state, id);

    if (getChatRouteFromPath()?.groupId === id) navigateHome();
    for (const thread of threads) disposeThreadChat(thread.id);
    dispatch(chatActions.removeGroup(id));
    return DarkwriteAPIClient.chat.deleteGroup(id).orTee(() => {
      dispatch(chatActions.upsertGroup(group));
      dispatch(chatActions.upsertThreads(threads));
    });
  };

export const createChatThread =
  (groupId: string, title: string) => (dispatch: AppDispatch) => {
    const thread = ChatThread.new({ groupId, title });
    dispatch(chatActions.setCollapsedGroup(null));
    dispatch(chatActions.upsertThreads([thread]));
    return DarkwriteAPIClient.chat
      .createThread(thread)
      .andTee(() => navigateToChatThread(groupId, thread.id))
      .map(() => thread)
      .orTee(() => dispatch(chatActions.removeThread(thread.id)));
  };

export const updateChatThread =
  (patch: Omit<ChatThreadPatch, "modifiedAt">) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const previous = selectChatThreadById(getState(), patch.id);
    if (!previous) return dwErrAsync("Thread not found.");
    const full: ChatThreadPatch = { ...patch, modifiedAt: now() };
    dispatch(chatActions.patchThread(full));
    return DarkwriteAPIClient.chat
      .updateThread(full)
      .orTee(() => dispatch(chatActions.upsertThreads([previous])));
  };

export const deleteChatThread =
  (id: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const thread = selectChatThreadById(getState(), id);
    if (!thread) return dwErrAsync("Thread not found.");

    if (getChatRouteFromPath()?.threadId === id) navigateHome();
    disposeThreadChat(id);
    dispatch(chatActions.removeThread(id));
    return DarkwriteAPIClient.chat
      .deleteThread(id)
      .orTee(() => dispatch(chatActions.upsertThreads([thread])));
  };

/** Folds the open group's threads away in the sidebar, or shows them
 * again. Expanding any other group opens it. */
export const toggleChatGroup =
  (params: {
    groupId: string;
    active: boolean;
    expanded: boolean;
    newThreadTitle: string;
  }) =>
  (dispatch: AppDispatch): DwResultAsync<unknown> => {
    const { groupId, active, expanded, newThreadTitle } = params;
    if (expanded) {
      dispatch(chatActions.setCollapsedGroup(groupId));
      return okAsync(undefined);
    }
    if (active) {
      dispatch(chatActions.setCollapsedGroup(null));
      return okAsync(undefined);
    }
    return dispatch(openChatGroup(groupId, newThreadTitle));
  };

/** Opens the newest thread of a group, or starts one if it has none. */
export const openChatGroup =
  (groupId: string, newThreadTitle: string) =>
  (dispatch: AppDispatch, getState: AppGetState): DwResultAsync<ChatThread> => {
    dispatch(chatActions.setCollapsedGroup(null));
    const threads = selectThreadsOfGroup(getState(), groupId);
    const latest = threads.at(-1);
    if (!latest) return dispatch(createChatThread(groupId, newThreadTitle));
    navigateToChatThread(groupId, latest.id);
    return okAsync(latest);
  };

export const saveChatAgentProfiles =
  (profiles: ChatAgentProfile[]) => (dispatch: AppDispatch) =>
    DarkwriteAPIClient.chat
      .saveAgentProfiles(profiles)
      .andTee(() => dispatch(chatActions.setAgentProfiles(profiles)));

/** Opens the thread's agent session, so its settings and commands show
 * before the first turn. Later changes arrive as session events. */
export const openChatSession = (threadId: string) => (dispatch: AppDispatch) =>
  DarkwriteAPIClient.chat.session
    .open(threadId)
    .map((session) => dispatch(chatActions.setSession(session)));

/** Changes a setting of the thread's session, such as the model, and keeps
 * it for every thread of the group. */
export const setChatConfigOption =
  (params: {
    threadId: string;
    groupId: string;
    configId: string;
    value: ChatConfigValue;
  }) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const group = selectChatGroupById(getState(), params.groupId);
    if (!group) return dwErrAsync("Chat not found.");
    return DarkwriteAPIClient.chat.session
      .setConfigOption(params.threadId, params.configId, params.value)
      .andThen((session) => {
        dispatch(chatActions.setSession(session));
        return dispatch(
          updateChatGroup({
            id: group.id,
            agentConfig: {
              ...group.agentConfig,
              [params.configId]: params.value,
            },
          }),
        );
      });
  };
