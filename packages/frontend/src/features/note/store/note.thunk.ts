import {
  type ApiResult,
  creationRank,
  type DwError,
  type DwResult,
  dwErr,
  dwErrAsync,
  type LayerPlacement,
  Note,
  type NotePartial,
  type NoteProperty,
  type ParentId,
  PropertyUpdater,
  planFavoriteReorder,
  planMove,
  planReorder,
  type RelativePlacement,
} from "@darkwrite/common";
import { t } from "i18next";
import { errAsync, okAsync } from "neverthrow";
import { DarkwriteAPIClient } from "@/api/api-client";
import { ensureNoteContent } from "@/features/editor/store/editor.thunk";
import {
  navigateOutOfNote,
  navigateOutOfNotes,
  navigateToNote,
} from "@/features/navigation/navigator";
import notify from "@/features/notifications/notify";
import type { AppDispatch, AppGetState } from "@/features/store/types";
import { offerUndo } from "@/features/undo/undo-store";
import { getCurrentWorkspaceId } from "@/features/workspaces/store/workspace.thunk";
import { KeyedDebouncedUpdater } from "@/lib/debounced-updater";
import { restoreFailToast } from "../note.toast";
import {
  selectAllNoteIdsByWorkspaceIdUnfiltered,
  selectAllNotesAsMap,
  selectNoteById,
  selectNoteIdsInTrash,
  selectNotesByParentId,
} from "./note-selectors";
import { notesSlice, removeNote, removeNotes, upsertNotes } from "./note-slice";

export interface CreateNoteArgs {
  parentId?: ParentId;
  navigateAfter?: boolean;
  overrides?: Partial<Note>;
}

const act = notesSlice.actions;

/**
 * Eagerly load all note metadata in a given workspace
 * @param workspaceId
 * @returns either the loaded notes or an error
 */
export const fetchNotesInWorkspace =
  (workspaceId: string) => (dispatch: AppDispatch) =>
    DarkwriteAPIClient.note
      .getAllByWorkspaceId(workspaceId)
      .andTee(({ notes }) => dispatch(act.upsertNotes(Object.values(notes))));

/**
 * Load all notes in the currently active workspace.
 * @returns either the loaded notes or an error
 */
export const loadNotesInCurrentWorkspace =
  () => (dispatch: AppDispatch, getState: AppGetState) => {
    const workspaceId = getCurrentWorkspaceId(getState);
    if (!workspaceId) return dwErr("Workspace not ready yet.");
    return dispatch(fetchNotesInWorkspace(workspaceId));
  };

/**
 * Reloads the current workspace's notes after the event stream was down,
 * dropping notes other apps deleted in the meantime.
 */
export const resyncNotesInCurrentWorkspace =
  () => (dispatch: AppDispatch, getState: AppGetState) => {
    const workspaceId = getCurrentWorkspaceId(getState);
    if (!workspaceId) return dwErrAsync("Workspace not ready yet.");
    return DarkwriteAPIClient.note
      .getAllByWorkspaceId(workspaceId)
      .andTee(({ notes }) => {
        const gone = selectAllNoteIdsByWorkspaceIdUnfiltered(
          getState(),
          workspaceId,
        ).filter((id) => !notes[id]);
        navigateOutOfNotes(gone);
        dispatch(act.removeMany(gone));
        dispatch(act.upsertNotes(Object.values(notes)));
      });
  };

/**
 * Derives the order key for a note appended to the end of its layer. The
 * result sorts strictly after every sibling; input order is not assumed.
 */
export const getCreationRank = creationRank;

/** Creates a new note with given parent ID.
 * No parent id, or null parent id, creates at the root.
 * @param navigateAfter optionally navigate to the new note once it's successfully created
 * */
export const createNote =
  ({ parentId = null, navigateAfter, overrides }: CreateNoteArgs) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const workspaceId = getCurrentWorkspaceId(getState);
    if (!workspaceId) return dwErrAsync("Workspace not ready yet.");

    const siblings = selectNotesByParentId(getState(), workspaceId, parentId);
    const note: Note = Note.new({
      id: crypto.randomUUID(),
      parentId: parentId,
      workspaceId,
      orderHint: getCreationRank(siblings).get(),
      ...overrides,
    });

    dispatch(act.upsertNotes([note]));

    return (
      DarkwriteAPIClient.note
        .create(note)
        // the server may place the note differently if the layer changed
        .andTee((stored) => dispatch(act.upsertNotes([stored])))
        .andTee(() => {
          if (navigateAfter) navigateToNote(note.id);
        })
        .orTee(() => dispatch(act.removeNote(note.id)))
    );
  };

export const duplicateNote =
  (noteId: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return dwErrAsync("Note not found.");
    return dispatch(ensureNoteContent(noteId))
      .andThen((doc) =>
        dispatch(
          createNote({
            parentId: note.parentId,
            navigateAfter: false,
            overrides: Note.duplicate(note),
          }),
        ).map((note) => ({
          doc,
          note,
        })),
      )
      .andThen(({ doc, note }) =>
        DarkwriteAPIClient.note
          .setDocument(note.id, JSON.stringify(doc))
          .map(() => note),
      );
  };

/**
 * Recover from a failed note update by reloading the entire workspace.
 * @param error captured from the result chain
 * @param dispatch
 * @returns the original error
 */
const reconcileOnFailedUpdate = (error: DwError, dispatch: AppDispatch) => {
  dispatch(loadNotesInCurrentWorkspace());
  return errAsync(error);
};

/**
 * Patch the given set of notes.
 * @param patches a list of changes to apply
 * @returns the result of the update
 */
export const updateManyNotes =
  (patches: NotePartial[]) => (dispatch: AppDispatch) => {
    dispatch(act.updateMany(patches.map((p) => ({ id: p.id, changes: p }))));
    return DarkwriteAPIClient.note
      .patchAll(patches)
      .orElse((e) => reconcileOnFailedUpdate(e, dispatch));
  };

/**
 * Patch a single note. (delegates to {@link updateManyNotes})
 * @param patch changes to apply
 * @returns the result of the update
 */
export const updateNote = (patch: NotePartial) => updateManyNotes([patch]);

const applyPatches = (patches: NotePartial[]) =>
  act.updateMany(patches.map((p) => ({ id: p.id, changes: p })));

/**
 * Runs a sidebar tree change. The local plan shows at once; the server then
 * plans again against its own copy, and what it stored wins.
 * @param plan the patches this app expects
 * @param send asks the server to make the change
 * @returns the patches the server stored
 */
const runTreeCommand =
  (plan: DwResult<NotePartial[]>, send: () => ApiResult<NotePartial[]>) =>
  (dispatch: AppDispatch) =>
    plan.asyncAndThen((patches) => {
      dispatch(applyPatches(patches));
      return send()
        .andTee((stored) => dispatch(applyPatches(stored)))
        .orElse((e) => reconcileOnFailedUpdate(e, dispatch));
    });

/**
 * Moves a note to the start or end of a tree layer.
 * @param sourceId the note we are moving
 * @param destinationId the new parent id
 * @param placement start or end
 * @returns the stored patches on success, error on failure
 */
export const moveNote =
  (
    sourceId: string,
    destinationId: ParentId,
    placement: LayerPlacement = "end",
  ) =>
  (dispatch: AppDispatch, getState: AppGetState) =>
    dispatch(
      runTreeCommand(
        planMove(
          selectAllNotesAsMap(getState()),
          sourceId,
          destinationId,
          placement,
        ),
        () => DarkwriteAPIClient.note.move(sourceId, destinationId, placement),
      ),
    );

export type { RelativePlacement };

/**
 * Reorders a note in the tree.
 * @param sourceId the note we are moving
 * @param anchorId the note we are moving relative to
 * @param placement side of the anchor note we should place it against
 * @returns the stored patches on success, error on failure
 */
export const reorderNote =
  (sourceId: string, anchorId: string, placement: RelativePlacement) =>
  (dispatch: AppDispatch, getState: AppGetState) =>
    dispatch(
      runTreeCommand(
        planReorder(
          selectAllNotesAsMap(getState()),
          sourceId,
          anchorId,
          placement,
        ),
        () => DarkwriteAPIClient.note.reorder(sourceId, anchorId, placement),
      ),
    );

/**
 * Favorites a note, or moves a favorite, next to an anchor favorite. With no
 * anchor the note goes to the end of the favorites.
 */
export const reorderFavorite =
  (
    noteId: string,
    anchorNoteId?: string,
    placement: RelativePlacement = "below",
  ) =>
  (dispatch: AppDispatch, getState: AppGetState) =>
    dispatch(
      runTreeCommand(
        planFavoriteReorder(
          selectAllNotesAsMap(getState()),
          noteId,
          anchorNoteId,
          placement,
        ),
        () =>
          DarkwriteAPIClient.note.reorderFavorite(
            noteId,
            anchorNoteId,
            placement,
          ),
      ),
    );

export const unfavorite = (noteId: string) => (dispatch: AppDispatch) =>
  dispatch(updateNote({ id: noteId, isFavorite: false }));

export const moveToTrash = (noteId: string) => (dispatch: AppDispatch) =>
  dispatch(
    updateNote({
      id: noteId,
      isTrashed: true,
      trashedAt: new Date().toISOString(),
    }),
  );

export const restoreFromTrash = (noteId: string) => (dispatch: AppDispatch) =>
  dispatch(updateNote({ id: noteId, isTrashed: false, trashedAt: null }));

export const permanentlyDeleteNote =
  (noteId: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    dispatch(removeNote(noteId));
    return DarkwriteAPIClient.note
      .delete(noteId)
      .andTee(() => navigateOutOfNote(noteId))
      .orTee(() => note && dispatch(upsertNotes([note])));
  };

/** Moves a note to the trash and offers to undo it. */
export const moveToTrashWithUndo =
  (noteId: string) => (dispatch: AppDispatch) =>
    dispatch(moveToTrash(noteId)).andTee(() =>
      offerUndo({
        label: t("undo.noteTrashed"),
        undo: () => dispatch(restoreFromTrash(noteId)).orTee(restoreFailToast),
      }),
    );

/** Removes a note from view at once, and deletes it for good once the undo
 * window closes. */
export const deleteNoteWithUndo =
  (noteId: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return;
    const putBack = () => dispatch(upsertNotes([note]));

    navigateOutOfNote(noteId);
    dispatch(removeNote(noteId));
    offerUndo({
      label: t("undo.noteDeleted"),
      undo: putBack,
      commit: () =>
        DarkwriteAPIClient.note.delete(noteId).orTee((error) => {
          putBack();
          notify.error(error.message);
        }),
    });
  };

export const clearTrash =
  () => (dispatch: AppDispatch, getState: AppGetState) => {
    const workspaceId = getCurrentWorkspaceId(getState);
    if (!workspaceId) return dwErrAsync("Workspace not ready yet.");
    const trashedNoteIds = selectNoteIdsInTrash(getState(), workspaceId);
    navigateOutOfNotes(trashedNoteIds);
    dispatch(removeNotes(trashedNoteIds));
    return DarkwriteAPIClient.note
      .clearTrash(workspaceId)
      .orElse((err) => reconcileOnFailedUpdate(err, dispatch));
  };

const propertyDebouncer = KeyedDebouncedUpdater(
  (dispatch: AppDispatch, noteId: string) =>
    dispatch(persistNoteProperties(noteId)),
);

export const persistNoteProperties =
  (noteId: string) => (dispatch: AppDispatch, getState: AppGetState) => {
    const state = getState();
    const note = selectNoteById(state, noteId);
    if (!note) return dwErrAsync("Note not found.");
    const { properties, propertyOrder } = note;
    return DarkwriteAPIClient.note
      .patchAll([{ id: noteId, properties, propertyOrder }])
      .orElse((err) => reconcileOnFailedUpdate(err, dispatch))
      .orTee(console.error);
  };

export const setNoteProperty =
  (
    noteId: string,
    propertyName: string,
    property: NoteProperty,
    debounce = false,
  ) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return dwErrAsync("Note not found.");

    const diff = PropertyUpdater.setNoteProperty(note, propertyName, property);
    dispatch(act.updateNote({ id: noteId, changes: diff }));

    if (debounce) {
      propertyDebouncer.for(noteId).update(dispatch, noteId);
      return okAsync();
    }

    return dispatch(persistNoteProperties(noteId));
  };

export const deleteNoteProperty =
  (noteId: string, propertyName: string) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return dwErrAsync("Note not found.");

    return PropertyUpdater.deleteNoteProperty(note, propertyName).asyncAndThen(
      (diff) => {
        dispatch(act.updateNote({ id: noteId, changes: diff }));
        return dispatch(persistNoteProperties(noteId));
      },
    );
  };

export const renameNoteProperty =
  (noteId: string, src: string, dest: string) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return dwErrAsync("Note not found.");
    return PropertyUpdater.renameNoteProperty(note, src, dest).asyncAndThen(
      (diff) => {
        dispatch(act.updateNote({ id: noteId, changes: diff }));
        return dispatch(persistNoteProperties(noteId));
      },
    );
  };

export const reorderNoteProperty =
  (
    noteId: string,
    source: string,
    dest: string,
    placement: "before" | "after",
  ) =>
  (dispatch: AppDispatch, getState: AppGetState) => {
    const note = selectNoteById(getState(), noteId);
    if (!note) return dwErrAsync("Note not found");
    return PropertyUpdater.reorderNoteProperty(
      note,
      source,
      dest,
      placement,
    ).asyncAndThen((diff) => {
      dispatch(act.updateNote({ id: noteId, changes: diff }));
      return dispatch(persistNoteProperties(noteId));
    });
  };
