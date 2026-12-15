import { createListenerMiddleware } from "@reduxjs/toolkit";
import { type DebouncedFunc, debounce } from "lodash";
import {
  acquireCollabDoc,
  releaseCollabDoc,
  writeCustomizations,
} from "@/features/collab/lib/collab-docs";
import type { RootState } from "@/features/store/types";
import { editorSlice } from "./editor-slice";

const AUTOSAVE_DEBOUNCE_MS = 300;

const editorMiddleware = createListenerMiddleware();

const debouncedSaves = new Map<string, DebouncedFunc<() => void>>();

export const flushPendingEditorSaves = () =>
  debouncedSaves.values().forEach((save) => save.flush());

/** Puts a note's style settings into its shared document, which the server
 * saves and other apps see. Note contents need no saving here: the editor
 * writes them into the shared document as you type. */
const saveCustomizations = (noteId: string, state: RootState) => {
  const customizations = state.editor.docs[noteId]?.customizations;
  if (!customizations) return;
  const collab = acquireCollabDoc(noteId);
  writeCustomizations(collab.doc, customizations);
  releaseCollabDoc(noteId);
};

editorMiddleware.startListening({
  actionCreator: editorSlice.actions.updateDocumentCustomizations,
  effect: (action, listenerApi) => {
    const { noteId } = action.payload;

    let debouncedSave = debouncedSaves.get(noteId);

    if (!debouncedSave) {
      debouncedSave = debounce(
        () => saveCustomizations(noteId, listenerApi.getState() as RootState),
        AUTOSAVE_DEBOUNCE_MS,
      );
      debouncedSaves.set(noteId, debouncedSave);
    }

    debouncedSave();
  },
});

export default editorMiddleware;
