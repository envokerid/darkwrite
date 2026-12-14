import { IconArchive } from "@tabler/icons-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArchiveItem } from "@/components/archive-item";
import {
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui";
import { ArchivedChatItem } from "@/features/chat/components/archived-chat-item";
import {
  type ArchivedChatEntry,
  selectArchivedChatEntries,
} from "@/features/chat/store/chat-selectors";
import { useDragState } from "@/features/dnd/use-drag-state";
import { navigateToNote } from "@/features/navigation/navigator";
import { SidebarItem } from "@/features/sidebar/sidebar-item";
import {
  useAppDispatch,
  useAppSelector,
  useAppStore,
} from "@/features/store/hooks";
import { cn, getNoteIcon } from "@/lib/utils";
import { useNoteById } from "../hooks/use-note-by-id";
import { useTrash } from "../hooks/use-trash";
import {
  restoreFailToast,
  restoreSuccessToast,
  trashFailToast,
} from "../note.toast";
import {
  deleteNoteWithUndo,
  moveToTrashWithUndo,
  restoreFromTrash,
} from "../store/note.thunk";
import { getMovingNote } from "../store/note-selectors";
import { NoteTitle } from "./note-title";
import { TrashMenu } from "./trash-menu";

const TrashItem = memo(function ({ noteId }: { noteId: string }) {
  const { note } = useNoteById(noteId);
  const dispatch = useAppDispatch();
  if (!note) return null;

  return (
    <ArchiveItem
      icon={getNoteIcon(note.icon)}
      title={<NoteTitle>{note.title}</NoteTitle>}
      onOpen={() => navigateToNote(noteId)}
      onRestore={() =>
        dispatch(restoreFromTrash(noteId))
          .andTee(restoreSuccessToast)
          .orTee(restoreFailToast)
      }
      onDelete={() => dispatch(deleteNoteWithUndo(noteId))}
    />
  );
});

type ArchivedEntry = { type: "note"; id: string } | ArchivedChatEntry;

/** Deleted notes of the workspace, then archived chats, which are global. */
function useArchivedEntries(query: string): ArchivedEntry[] {
  const { noteIds } = useTrash(query);
  const chats = useAppSelector((state) =>
    selectArchivedChatEntries(state, query),
  );
  return useMemo(
    () => [...noteIds.map((id) => ({ type: "note" as const, id })), ...chats],
    [noteIds, chats],
  );
}

function TrashList({ query }: { query: string }) {
  const entries = useArchivedEntries(query);
  const parentRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  const virtual = useVirtualizer({
    count: entries.length,
    estimateSize: () => 32,
    getScrollElement: () => parentRef.current,
    getItemKey: (i) => `${entries[i].type}:${entries[i].id}`,
    overscan: 5,
  });

  useEffect(() => {
    virtual.scrollToIndex(0);
  }, [query]);

  if (entries.length === 0)
    return (
      <span className="p-4 flex justify-center items-center">
        {t("search.noResult")}
      </span>
    );

  return (
    <div
      ref={parentRef}
      className="h-full overflow-y-auto scroll-view pl-1 pr-1 gutter-stable pt-0 pb-1 w-full"
    >
      <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
        {virtual.getVirtualItems().map((v) => {
          const entry = entries[v.index];
          return (
            <div
              key={v.key}
              style={{
                height: v.size,
                transform: `translateY(${v.start}px)`,
              }}
              className="absolute top-0 left-0 w-full"
            >
              {entry.type === "note" ? (
                <TrashItem noteId={entry.id} />
              ) : (
                <ArchivedChatItem entry={entry} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TrashWidget() {
  const [query, setQuery] = useState("");

  const {
    isDraggingOver,
    onDragEnter,
    onDragLeave,
    onDragOver,
    setIsDraggingOver,
  } = useDragState();

  const { t } = useTranslation();
  const store = useAppStore();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <SidebarItem
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={(e) => {
            setIsDraggingOver(false);
            const note = getMovingNote(e, store.getState());
            if (note)
              store
                .dispatch(moveToTrashWithUndo(note.id))
                .orTee(trashFailToast);
          }}
          className={cn("col-span-2", isDraggingOver && "bg-destructive/20")}
        >
          <IconArchive size={18} />
          <span>
            {t(
              isDraggingOver
                ? "sidebar.notes.contextmenu.trash"
                : "sidebar.button.trash",
            )}
          </span>
        </SidebarItem>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        sticky="always"
        className="w-80 ml-2 grid grid-rows-[auto_1fr] bg-view-2/80 top-highlight max-h-[60vh] min-h-120 p-0 mb-2"
      >
        <div className="p-1 flex gap-0.5">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("sidebar.trash.search")}
            className="bg-secondary/50 rounded-lg top-highlight border-border/25"
          />
          <TrashMenu />
        </div>
        <TrashList query={query} />
      </PopoverContent>
    </Popover>
  );
}
