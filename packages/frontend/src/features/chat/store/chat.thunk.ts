import {
  type ChatAgentProfile,
  type ChatConfigValue,
  ChatGroup,
  type ChatGroupPatch,
  ChatThread,
  type ChatThreadPatch,
  dwErrAsync,
  GENERAL_CHAT_GROUP_ID,
  Rank,
} from "@darkwrite/common";
import { t } from "i18next";
import { okAsync } from "neverthrow";
import { DarkwriteAPIClient } from "@/api/api-client";
import { navigateHome } from "@/features/navigation/navigator";
import type { AppDispatch, AppGetState } from "@/features/store/types";
import { offerUndo } from "@/features/undo/undo-store";
import {
  getChatRouteFromPath,
  navigateToChatThread,
} from "../lib/chat-navigation";
import { disposeThreadChat } from "../lib/chat-registry";
import { reportChatError } from "../lib/report-chat-error";
import {
  selectChatAgentProfiles,
  selectChatGroupById,
  selectChatThreadById,
  selectSortedChatGroups,
  selectThreadsOfGroup,
} from "./chat-selectors";
import {
  chatActions,
  readChatGroupsOpen,
  writeChatGroupsOpen,
} from "./chat-slice";

const now = () => new Date().toISOString();

export const loadChats = () => (dispatch: AppDispatch) => {
  dispatch(chatActions.setGroupsOpen(readChatGroupsOpen()));
  return DarkwriteAPIClient.chat
    .getAll()
    .andTee((list) => dispatch(chatActions.setAll(list)))
    .andThen(() => DarkwriteAPIClient.chat.getAgentProfiles())
    .andTee((profiles) => dispatch(chatActions.setAgentProfiles(profiles)));
};

/** Shows or hides the groups under the sidebar's Groups header. */
export const setChatGroupsOpen = (open: boolean) => (dispatch: AppDispatch) => {
  writeChatGroupsOpen(open);
  dispatch(chatActions.setGroupsOpen(open));
};

/** Creates an empty group, shows it expanded and opens its settings, so it
 * can be named and given instructions. New threads in it start with the
 * General group's agent and settings. */
export const createChatGroup =
  (title: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const state = getState();
    const general = selectChatGroupById(state, GENERAL_CHAT_GROUP_ID);
    const agentProfileId =
      general?.agentProfileId ?? selectChatAgentProfiles(state)[0]?.id;
    if (!agentProfileId) return dwErrAsync("No chat agent is configured.");

    const last = selectSortedChatGroups(state).at(-1);
    const group = {
      ...ChatGroup.new({
        title,
        agentProfileId,
        orderHint: last
          ? new Rank(last.orderHint).next().get()
          : Rank.default().get(),
      }),
      agentConfig: general?.agentConfig ?? null,
    };

    dispatch(setChatGroupsOpen(true));
    dispatch(chatActions.upsertGroup(group));
    dispatch(chatActions.expandGroup(group.id));
    return DarkwriteAPIClient.chat
      .createGroup(group)
      .andTee(() =>
        dispatch(
          chatActions.openDialog({ kind: "groupSettings", id: group.id }),
        ),
      )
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

/** Removes a group and its threads from view at once, and deletes them for
 * good once the undo window closes. */
export const deleteChatGroup =
  (id: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    if (id === GENERAL_CHAT_GROUP_ID) return;
    const state = getState();
    const group = selectChatGroupById(state, id);
    if (!group) return;
    const threads = selectThreadsOfGroup(state, id);
    const putBack = () => {
      dispatch(chatActions.upsertGroup(group));
      dispatch(chatActions.upsertThreads(threads));
    };

    if (getChatRouteFromPath()?.groupId === id) navigateHome();
    dispatch(chatActions.removeGroup(id));
    offerUndo({
      label: t("undo.chatDeleted"),
      undo: putBack,
      commit: () => {
        for (const thread of threads) disposeThreadChat(thread.id);
        reportChatError(DarkwriteAPIClient.chat.deleteGroup(id).orTee(putBack));
      },
    });
  };

/** Creates a thread in the group and opens it. It starts with the group's
 * agent and settings, and gets a folder of its own. */
export const createChatThread =
  (groupId: string, title: string) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const state = getState();
    const group = selectChatGroupById(state, groupId);
    if (!group) return dwErrAsync("Chat group not found.");
    const profiles = selectChatAgentProfiles(state);
    const known = profiles.some((p) => p.id === group.agentProfileId);
    const agentProfileId = known ? group.agentProfileId : profiles[0]?.id;
    if (!agentProfileId) return dwErrAsync("No chat agent is configured.");

    const thread = ChatThread.new({
      groupId,
      title,
      agentProfileId,
      agentConfig: known ? group.agentConfig : null,
    });
    if (groupId !== GENERAL_CHAT_GROUP_ID)
      dispatch(chatActions.expandGroup(groupId));
    dispatch(chatActions.upsertThreads([thread]));
    return DarkwriteAPIClient.chat
      .createThread(thread)
      .andTee(() => navigateToChatThread(groupId, thread.id))
      .map(() => thread)
      .orTee(() => dispatch(chatActions.removeThread(thread.id)));
  };

/** Moves a thread to another group. It keeps its agent, settings and folder;
 * the new group's instructions apply from its next message. */
export const moveChatThread =
  (id: string, groupId: string) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const thread = selectChatThreadById(getState(), id);
    if (!thread || thread.groupId === groupId) return okAsync(undefined);
    if (groupId !== GENERAL_CHAT_GROUP_ID)
      dispatch(chatActions.expandGroup(groupId));
    return dispatch(updateChatThread({ id, groupId })).andTee(() => {
      if (getChatRouteFromPath()?.threadId === id)
        navigateToChatThread(groupId, id);
    });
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

/** Removes a thread from view at once, and deletes it for good once the
 * undo window closes. */
export const deleteChatThread =
  (id: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const thread = selectChatThreadById(getState(), id);
    if (!thread) return;
    const putBack = () => dispatch(chatActions.upsertThreads([thread]));

    if (getChatRouteFromPath()?.threadId === id) navigateHome();
    dispatch(chatActions.removeThread(id));
    offerUndo({
      label: t("undo.threadDeleted"),
      undo: putBack,
      commit: () => {
        disposeThreadChat(id);
        reportChatError(
          DarkwriteAPIClient.chat.deleteThread(id).orTee(putBack),
        );
      },
    });
  };

/** Hides a group and its threads from the sidebar, keeping them stored. */
export const archiveChatGroup = (id: string) => (dispatch: AppDispatch) => {
  if (id === GENERAL_CHAT_GROUP_ID)
    return dwErrAsync("The General group cannot be archived.");
  if (getChatRouteFromPath()?.groupId === id) navigateHome();
  return dispatch(updateChatGroup({ id, archivedAt: now() })).andTee(() =>
    offerUndo({
      label: t("undo.chatArchived"),
      undo: () => reportChatError(dispatch(restoreChatGroup(id))),
    }),
  );
};

export const restoreChatGroup = (id: string) => (dispatch: AppDispatch) =>
  dispatch(updateChatGroup({ id, archivedAt: null }));

/** Hides a thread from the sidebar, keeping its messages stored. */
export const archiveChatThread = (id: string) => (dispatch: AppDispatch) => {
  if (getChatRouteFromPath()?.threadId === id) navigateHome();
  return dispatch(updateChatThread({ id, archivedAt: now() })).andTee(() =>
    offerUndo({
      label: t("undo.threadArchived"),
      undo: () => reportChatError(dispatch(restoreChatThread(id))),
    }),
  );
};

export const restoreChatThread = (id: string) => (dispatch: AppDispatch) =>
  dispatch(updateChatThread({ id, archivedAt: null }));

export const saveChatAgentProfiles =
  (profiles: ChatAgentProfile[]) => (dispatch: AppDispatch) =>
    DarkwriteAPIClient.chat
      .saveAgentProfiles(profiles)
      .andTee(() => dispatch(chatActions.setAgentProfiles(profiles)));

/** Asks every agent again what it offers, e.g. after the user changed an
 * agent's models. */
export const refreshChatAgentCatalog = () => (dispatch: AppDispatch) =>
  DarkwriteAPIClient.chat.session
    .refreshCatalog()
    .map((catalog) => dispatch(chatActions.setAgentCatalog(catalog)));

/** Changes a setting of the thread's session, such as the model, and keeps
 * it with the thread. Other threads are not affected. */
export const setChatConfigOption =
  (params: { threadId: string; configId: string; value: ChatConfigValue }) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const thread = selectChatThreadById(getState(), params.threadId);
    if (!thread) return dwErrAsync("Thread not found.");
    // Save first: the composer shows the saved value at once. A thread
    // without a session gets it when its first message opens one.
    return dispatch(
      updateChatThread({
        id: thread.id,
        agentConfig: {
          ...thread.agentConfig,
          [params.configId]: params.value,
        },
      }),
    )
      .andThen(() =>
        DarkwriteAPIClient.chat.session.setConfigOption(
          thread.id,
          params.configId,
          params.value,
        ),
      )
      .map((session) => {
        if (session) dispatch(chatActions.setSession(session));
      });
  };
