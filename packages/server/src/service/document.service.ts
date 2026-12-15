import type { NoteContent } from "@darkwrite/common";
import _ from "lodash";
import type { IBlobStore } from "@/lib/blob-store";
import type { IDocumentStore } from "../lib/document-store";

/** Reads a stored note document. Anything unreadable becomes empty. */
export function parseNoteContent(documentStr: string): NoteContent {
  const document = _.attempt(() => JSON.parse(documentStr));
  const returnValue: NoteContent = { contents: {}, customizations: {} };
  if (document instanceof Error) {
    return returnValue;
  }
  if ("customizations" in document)
    returnValue.customizations = document.customizations;
  if ("contents" in document) returnValue.contents = document.contents;
  return returnValue;
}

/** The live editing state file of a note. */
export const ydocFileName = (noteId: string) => `${noteId}.ydoc`;

/** Reads and writes note documents: the JSON copy, plus the live editing
 * state that is deleted along with it. */
export function DocumentService(
  documentStore: IDocumentStore,
  ydocStore: IBlobStore,
) {
  function getNoteContent(noteId: string) {
    return documentStore.read(noteId).map(parseNoteContent);
  }

  function setNoteContent(noteId: string, content: string) {
    return documentStore.write(noteId, content);
  }

  function deleteNoteContent(noteId: string) {
    return documentStore
      .delete(noteId)
      .andThen(() => ydocStore.delete(ydocFileName(noteId)));
  }

  return {
    ydocStore,
    getNoteContent,
    setNoteContent,
    deleteNoteContent,
  };
}

export type IDocumentService = ReturnType<typeof DocumentService>;
