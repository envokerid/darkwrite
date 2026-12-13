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
  const thread = ChatThread.new({ groupId: first.id, title: "Thread" });
  store.dispatch(
    chatActions.setAll({ groups: [first, second], threads: [thread] }),
  );
  const tree = (activeGroupId: string | null) =>
    selectChatSidebarTree(store.getState(), activeGroupId);
  return { store, first, second, thread, tree };
};

describe("selectChatSidebarTree", () => {
  it("shows the threads of the active group only", () => {
    const { first, second, thread, tree } = setup();

    expect(tree(first.id).slice(2)).toEqual([
      { type: "chatGroup", id: first.id, active: true, expanded: true },
      { type: "chatThread", id: thread.id, groupId: first.id },
      {
        type: "chatNewThread",
        id: `new-thread-${first.id}`,
        groupId: first.id,
      },
      { type: "chatGroup", id: second.id, active: false, expanded: false },
    ]);
  });

  it("hides the threads of a collapsed active group", () => {
    const { store, first, second, tree } = setup();
    store.dispatch(chatActions.setCollapsedGroup(first.id));

    expect(tree(first.id).slice(2)).toEqual([
      { type: "chatGroup", id: first.id, active: true, expanded: false },
      { type: "chatGroup", id: second.id, active: false, expanded: false },
    ]);
  });

  it("shows the threads again once the group is expanded", () => {
    const { store, first, tree } = setup();
    store.dispatch(chatActions.setCollapsedGroup(first.id));
    store.dispatch(chatActions.setCollapsedGroup(null));

    expect(tree(first.id)[2]).toEqual({
      type: "chatGroup",
      id: first.id,
      active: true,
      expanded: true,
    });
  });
});
