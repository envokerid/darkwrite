// @vitest-environment jsdom
import { ChatGroup, ChatThread, Rank } from "@darkwrite/common";
import { describe, expect, it } from "vitest";
import { createAppStore } from "@/features/store/redux";
import { selectChatSidebarTree } from "./chat-sidebar-selectors";
import { chatActions } from "./chat-slice";

const setup = () => {
  const store = createAppStore();
  const first = ChatGroup.new({
    title: "First",
    agentProfileId: "opencode",
    orderHint: Rank.default().get(),
  });
  const second = ChatGroup.new({
    title: "Second",
    agentProfileId: "opencode",
    orderHint: Rank.default().next().get(),
  });
  const firstThread = ChatThread.new({ groupId: first.id, title: "A" });
  const secondThread = ChatThread.new({ groupId: second.id, title: "B" });
  store.dispatch(
    chatActions.setAll({
      groups: [first, second],
      threads: [firstThread, secondThread],
    }),
  );
  const tree = (activeGroupId: string | null) =>
    selectChatSidebarTree(store.getState(), activeGroupId).slice(2);
  return { store, first, second, firstThread, secondThread, tree };
};

const groupRow = (id: string, active: boolean, expanded: boolean) => ({
  type: "chatGroup",
  id,
  active,
  expanded,
});

const threadRows = (groupId: string, threadId: string) => [
  { type: "chatThread", id: threadId, groupId },
  { type: "chatNewThread", id: `new-thread-${groupId}`, groupId },
];

describe("selectChatSidebarTree", () => {
  it("expands several groups at once", () => {
    const { store, first, second, firstThread, secondThread, tree } = setup();
    store.dispatch(chatActions.toggleGroup(first.id));
    store.dispatch(chatActions.toggleGroup(second.id));

    expect(tree(first.id)).toEqual([
      groupRow(first.id, true, true),
      ...threadRows(first.id, firstThread.id),
      groupRow(second.id, false, true),
      ...threadRows(second.id, secondThread.id),
    ]);
  });

  it("collapses one group without touching the others", () => {
    const { store, first, second, secondThread, tree } = setup();
    store.dispatch(chatActions.toggleGroup(first.id));
    store.dispatch(chatActions.toggleGroup(second.id));
    store.dispatch(chatActions.toggleGroup(first.id));

    expect(tree(first.id)).toEqual([
      groupRow(first.id, true, false),
      groupRow(second.id, false, true),
      ...threadRows(second.id, secondThread.id),
    ]);
  });

  it("leaves archived groups and threads out", () => {
    const { store, first, second, firstThread, tree } = setup();
    store.dispatch(chatActions.toggleGroup(first.id));
    const archivedAt = new Date().toISOString();
    store.dispatch(chatActions.patchGroup({ id: second.id, archivedAt }));
    store.dispatch(chatActions.patchThread({ id: firstThread.id, archivedAt }));

    expect(tree(null)).toEqual([
      groupRow(first.id, false, true),
      {
        type: "chatNewThread",
        id: `new-thread-${first.id}`,
        groupId: first.id,
      },
    ]);
  });
});
