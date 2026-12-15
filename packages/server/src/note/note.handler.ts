import {
  creationRank,
  type INoteAPI,
  type LayerPlacement,
  layerOf,
  type Note,
  type NotePartial,
  type NotesResponseDTO,
  okVoid,
  type ParentId,
  planFavoriteReorder,
  planMove,
  planReorder,
  type RelativePlacement,
} from "@darkwrite/common";
import type { ICollabService } from "@/collab/collab.service";
import type { NoteRow } from "@/db/schema";
import type { IEventHub } from "@/events/event-hub";
import type { SerialQueue } from "@/lib/serial-queue";
import { parseNoteContent } from "@/service/document.service";
import type { INoteService } from "./note.service";
import { notesToDto, noteToDto } from "./note-mapper";
import type { INoteQueryService } from "./note-query.service";

const aggregateResponse = (notes: NoteRow[]) =>
  ({ notes: notesToDto(notes) }) satisfies NotesResponseDTO;

/** Note calls. Every change to the tree runs through one queue, plans
 * against the stored notes, and is broadcast to every connected app. */
export function NoteAPI(deps: {
  noteService: INoteService;
  noteQueryService: INoteQueryService;
  collab: Pick<ICollabService, "read" | "write">;
  events: IEventHub;
  queue: ReturnType<typeof SerialQueue>;
}): INoteAPI {
  const { noteService, noteQueryService, collab, events, queue } = deps;

  const notesOf = (workspaceId: string) =>
    noteQueryService.getAllByWorkspaceId(workspaceId).map(notesToDto);

  const broadcastRows = (rows: NoteRow[]) =>
    events.broadcast({ type: "notes.upserted", notes: rows.map(noteToDto) });

  const apply = (patches: NotePartial[]) =>
    noteService
      .patchAll(patches)
      .andTee(broadcastRows)
      .map(() => patches);

  /** Plans a tree change against the workspace of `noteId`, then applies
   * it. */
  const planAndApply = (
    noteId: string,
    plan: (notes: Record<string, Note>) => ReturnType<typeof planMove>,
  ) =>
    queue(() =>
      noteService
        .findById(noteId)
        .andThen((row) => notesOf(row.workspaceId))
        .andThen((notes) => plan(notes))
        .andThen(apply),
    );

  const create = (note: Note) =>
    queue(() =>
      notesOf(note.workspaceId).andThen((notes) => {
        const siblings = layerOf(notes, note.workspaceId, note.parentId);
        const stored: Note = {
          ...note,
          orderHint: creationRank(siblings).get(),
        };
        return noteService.create(stored).map(() => stored);
      }),
    ).andTee((stored) =>
      events.broadcast({ type: "notes.upserted", notes: [stored] }),
    );

  // goes through the live document, so apps editing the note see it at once
  const setDocument = (id: string, jsonStr: string) =>
    collab
      .write(id, parseNoteContent(jsonStr))
      .andThen(
        () => noteService.setModificationDate(id, new Date()).orElse(okVoid), // unimportant side effect
      )
      .map(() => {});

  return {
    create,
    move: (
      sourceId: string,
      destinationId: ParentId,
      placement: LayerPlacement,
    ) =>
      planAndApply(sourceId, (notes) =>
        planMove(notes, sourceId, destinationId, placement),
      ),
    reorder: (
      sourceId: string,
      anchorId: string,
      placement: RelativePlacement,
    ) =>
      planAndApply(sourceId, (notes) =>
        planReorder(notes, sourceId, anchorId, placement),
      ),
    reorderFavorite: (
      noteId: string,
      anchorId: string | undefined,
      placement: RelativePlacement,
    ) =>
      planAndApply(noteId, (notes) =>
        planFavoriteReorder(notes, noteId, anchorId, placement),
      ),
    patchAll: (patches: NotePartial[]) =>
      queue(() => noteService.patchAll(patches))
        .andTee(broadcastRows)
        .map(() => {}),
    delete: (id: string) =>
      queue(() => noteService.deleteById(id)).andTee(() =>
        events.broadcast({ type: "notes.removed", ids: [id] }),
      ),
    clearTrash: (workspaceId: string) =>
      queue(() => noteService.emptyTrash(workspaceId))
        .andTee((ids) => events.broadcast({ type: "notes.removed", ids }))
        .map(() => {}),
    getAllByWorkspaceId: (workspaceId: string) =>
      noteQueryService.getAllByWorkspaceId(workspaceId).map(aggregateResponse),
    getDocument: (id: string) =>
      collab.read(id).map((document) => ({ document })),
    setDocument,
  };
}
