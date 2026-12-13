import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef } from "react";
import {
  ChatSidebarRow,
  chatRowHeight,
} from "@/features/chat/components/chat-sidebar-row";
import { useChatSidebarItems } from "@/features/chat/hooks/use-chat-sidebar-items";
import {
  type ChatTreeItem,
  isChatTreeItem,
} from "@/features/chat/store/chat-sidebar-selectors";
import { useNoteList } from "../hooks/use-note-list";
import type { NoteTreeItem } from "../store/notes-ui-selectors";
import { NoteItem } from "./note-item";

type SidebarItem = NoteTreeItem | ChatTreeItem;

const noteRowHeight = (item: NoteTreeItem) => {
  switch (item.type) {
    case "allNotesHeading":
    case "favoriteHeading":
    case "item":
    case "favorite":
    case "createNew":
      return 32;

    case "spacer":
      return 8;
  }
};

const rowHeight = (item: SidebarItem) =>
  isChatTreeItem(item) ? chatRowHeight(item) : noteRowHeight(item);

const getItemKey = (item: SidebarItem) =>
  isChatTreeItem(item)
    ? `chat-${item.type}-${item.id}`
    : `${item.id}-${item.type}-${item.depth}`;

export function FlatNoteList() {
  const { items: noteItems } = useNoteList();
  const { items: chatItems, route: chatRoute } = useChatSidebarItems();
  // Chats sit below all notes, like a third section of the tree.
  const items = useMemo<SidebarItem[]>(
    () => [...noteItems, ...chatItems],
    [noteItems, chatItems],
  );
  const container = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    estimateSize: (idx) => rowHeight(items[idx]),
    getScrollElement: () => container.current,
    getItemKey: (idx) => getItemKey(items[idx]),
    overscan: 5,
  });

  return (
    <div
      ref={container}
      className="h-full w-full grow pl-2 py-0 overflow-y-auto scroll-view gutter-stable gutter-compensated"
    >
      <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
        {virtualizer.getVirtualItems().map((v) => {
          const item = items[v.index];
          return (
            <div
              key={v.key}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: v.size,
                transform: `translateY(${v.start}px)`,
              }}
            >
              {isChatTreeItem(item) ? (
                <ChatSidebarRow item={item} route={chatRoute} />
              ) : (
                <NoteItem item={item} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
