import type {
  ChatAgentProfile,
  ChatGroup,
  ChatGroupPatch,
  ChatSessionState,
  ChatThread,
  ChatThreadPatch,
} from "@darkwrite/common";
import {
  createEntityAdapter,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

export const chatGroupAdapter = createEntityAdapter<ChatGroup>();
export const chatThreadAdapter = createEntityAdapter<ChatThread>();

/** Dialogs opened from sidebar rows. Rows are virtualized and unmount while
 * scrolled away, so the dialogs live in one host driven by this state. */
export type ChatDialog =
  | { kind: "renameGroup"; id: string }
  | { kind: "deleteGroup"; id: string }
  | { kind: "groupSettings"; id: string }
  | { kind: "renameThread"; id: string }
  | { kind: "deleteThread"; id: string };

const SECTION_OPEN_KEY = "dw-chats-section-open";

export const readChatsSectionOpen = () =>
  localStorage.getItem(SECTION_OPEN_KEY) !== "false";

export const writeChatsSectionOpen = (open: boolean) =>
  localStorage.setItem(SECTION_OPEN_KEY, String(open));

export const chatSlice = createSlice({
  name: "chat",
  initialState: {
    groups: chatGroupAdapter.getInitialState(),
    threads: chatThreadAdapter.getInitialState(),
    agentProfiles: [] as ChatAgentProfile[],
    sectionOpen: true,
    /** The open group, when its threads are folded away in the sidebar.
     * Only the open group can show its threads, so one id is enough. */
    collapsedGroupId: null as string | null,
    dialog: null as ChatDialog | null,
    /** The agent session behind each thread that has one open, as the main
     * process last reported it. */
    sessions: {} as Record<string, ChatSessionState>,
  },
  reducers: {
    setAll: (
      state,
      action: PayloadAction<{ groups: ChatGroup[]; threads: ChatThread[] }>,
    ) => {
      chatGroupAdapter.setAll(state.groups, action.payload.groups);
      chatThreadAdapter.setAll(state.threads, action.payload.threads);
    },
    upsertGroup: (state, action: PayloadAction<ChatGroup>) => {
      chatGroupAdapter.upsertOne(state.groups, action.payload);
    },
    patchGroup: (state, action: PayloadAction<ChatGroupPatch>) => {
      const { id, ...changes } = action.payload;
      chatGroupAdapter.updateOne(state.groups, { id, changes });
    },
    removeGroup: (state, action: PayloadAction<string>) => {
      chatGroupAdapter.removeOne(state.groups, action.payload);
      const threadIds = Object.values(state.threads.entities)
        .filter((t) => t.groupId === action.payload)
        .map((t) => t.id);
      chatThreadAdapter.removeMany(state.threads, threadIds);
    },
    upsertThreads: (state, action: PayloadAction<ChatThread[]>) => {
      chatThreadAdapter.upsertMany(state.threads, action.payload);
    },
    patchThread: (state, action: PayloadAction<ChatThreadPatch>) => {
      const { id, ...changes } = action.payload;
      chatThreadAdapter.updateOne(state.threads, { id, changes });
    },
    removeThread: (state, action: PayloadAction<string>) => {
      chatThreadAdapter.removeOne(state.threads, action.payload);
      delete state.sessions[action.payload];
    },
    setAgentProfiles: (state, action: PayloadAction<ChatAgentProfile[]>) => {
      state.agentProfiles = action.payload;
    },
    setSectionOpen: (state, action: PayloadAction<boolean>) => {
      state.sectionOpen = action.payload;
    },
    setCollapsedGroup: (state, action: PayloadAction<string | null>) => {
      state.collapsedGroupId = action.payload;
    },
    openDialog: (state, action: PayloadAction<ChatDialog>) => {
      state.dialog = action.payload;
    },
    closeDialog: (state) => {
      state.dialog = null;
    },
    setSession: (state, action: PayloadAction<ChatSessionState>) => {
      state.sessions[action.payload.threadId] = action.payload;
    },
  },
});

export const chatActions = chatSlice.actions;
