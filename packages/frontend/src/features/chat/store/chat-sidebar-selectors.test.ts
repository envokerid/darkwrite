// @vitest-environment jsdom
import {
  ChatGroup,
  ChatThread,
  GENERAL_CHAT_GROUP_ID,
  Rank,
} from "@darkwrite/common";
import { describe, expect, it } from "vitest";
import { createAppStore } from "@/features/store/redux";
import { selectChatSidebarTree } from "./chat-sidebar-selectors";
import { chatActions } from "./chat-slice";

const newGroup = (title: string, orderHint: string) =>
  ChatGroup.new({ title, agentProfileId: "opencode", orderHint });

const newThread = (groupId: string, title: string) =>
  ChatThread.new({
    groupId,
    title,
    agentProfileId: "opencode",
    agentConfig: null,
  });

const setup = () => {
  const store = createAppStore();
  const general = {
    ...newGroup("General", Rank.default().get()),
    id: GENERAL_CHAT_GROUP_ID,
  };
  const first = newGroup("First", Rank.default().get());
  const second = newGroup("Second", Rank.default().next().get());
  const loose = newThread(general.id, "Loose");
  const firstThread = newThread(first.id, "A");
  const secondThread = newThread(second.id, "B");
  store.dispatch(
    chatActions.setAll({
      groups: [general, first, second],
      threads: [loose, firstThread, secondThread],
    }),
  );
  const tree = (activeGroupId: string | null) =>
    selectChatSidebarTree(store.getState(), activeGroupId);
  return { store, first, second, loose, firstThread, secondThread, tree };
};

const head = (looseId: string) => [
  { type: "chatsHeading", id: "chats-heading" },
  {
    type: "chatThread",
    id: looseId,
    groupId: GENERAL_CHAT_GROUP_ID,
    nested: false,
  },
  { type: "chatsSpacer", id: "groups-spacer" },
  { type: "groupsHeading", id: "groups-heading", expanded: true },
];

const notesSpacer = { type: "chatsSpacer", id: "notes-spacer" };

const groupRow = (id: string, active: boolean, expanded: boolean) => ({
  type: "chatGroup",
  id,
  active,
  expanded,
});

const threadRows = (groupId: string, threadId: string) => [
  { type: "chatThread", id: threadId, groupId, nested: true },
  { type: "chatNewThread", id: `new-thread-${groupId}`, groupId },
];

describe("selectChatSidebarTree", () => {
  it("lists General flat under Chats and expands groups independently", () => {
    const { store, first, second, loose, secondThread, tree } = setup();
    store.dispatch(chatActions.toggleGroup(first.id));
    store.dispatch(chatActions.toggleGroup(second.id));
    store.dispatch(chatActions.toggleGroup(first.id));

    expect(tree(first.id)).toEqual([
      ...head(loose.id),
      groupRow(first.id, true, false),
      groupRow(second.id, false, true),
      ...threadRows(second.id, secondThread.id),
      notesSpacer,
    ]);
  });

  it("follows a thread moved to another group", () => {
    const { store, first, second, loose, firstThread, tree } = setup();
    store.dispatch(chatActions.toggleGroup(second.id));
    store.dispatch(
      chatActions.patchThread({ id: firstThread.id, groupId: second.id }),
    );

    expect(tree(null)).toEqual([
      ...head(loose.id),
      groupRow(first.id, false, false),
      groupRow(second.id, false, true),
      {
        type: "chatThread",
        id: firstThread.id,
        groupId: second.id,
        nested: true,
      },
      expect.objectContaining({ type: "chatThread", groupId: second.id }),
      {
        type: "chatNewThread",
        id: `new-thread-${second.id}`,
        groupId: second.id,
      },
      notesSpacer,
    ]);
  });

  it("folds every group away under a collapsed Groups header", () => {
    const { store, second, loose, tree } = setup();
    store.dispatch(chatActions.toggleGroup(second.id));
    store.dispatch(chatActions.setGroupsOpen(false));

    expect(tree(null)).toEqual([
      ...head(loose.id).slice(0, -1),
      { type: "groupsHeading", id: "groups-heading", expanded: false },
      notesSpacer,
    ]);
  });

  it("leaves archived groups and threads out", () => {
    const { store, first, second, loose, tree } = setup();
    const archivedAt = new Date().toISOString();
    store.dispatch(chatActions.patchGroup({ id: second.id, archivedAt }));
    store.dispatch(chatActions.patchThread({ id: loose.id, archivedAt }));

    expect(tree(null)).toEqual([
      { type: "chatsHeading", id: "chats-heading" },
      { type: "chatsEmpty", id: "chats-empty" },
      { type: "chatsSpacer", id: "groups-spacer" },
      { type: "groupsHeading", id: "groups-heading", expanded: true },
      groupRow(first.id, false, false),
      notesSpacer,
    ]);
  });
});
