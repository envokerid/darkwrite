import { useEffect, useState } from "react";
import { editorSlice } from "@/features/editor/store/editor-slice";
import { useAppDispatch } from "@/features/store/hooks";
import {
  acquireCollabDoc,
  type CollabDoc,
  customizationsMap,
  readCustomizations,
  releaseCollabDoc,
} from "../lib/collab-docs";

/**
 * Opens a note's shared document for an editor. Returns it once it has
 * synced with the server, and null until then. Style changes other people
 * make to the note are copied into the editor state.
 */
export function useCollabDoc(noteId: string) {
  const dispatch = useAppDispatch();
  const [synced, setSynced] = useState<CollabDoc | null>(null);

  useEffect(() => {
    const collab = acquireCollabDoc(noteId);
    const applyCustomizations = () => {
      const customizations = readCustomizations(collab.doc);
      if (customizations)
        dispatch(
          editorSlice.actions.replaceCustomizations({ noteId, customizations }),
        );
    };
    const onSynced = () => {
      applyCustomizations();
      setSynced(collab);
    };
    const onMetaChange = (_event: unknown, transaction: { local: boolean }) => {
      if (!transaction.local) applyCustomizations();
    };

    if (collab.provider.isSynced) onSynced();
    else collab.provider.on("synced", onSynced);
    customizationsMap(collab.doc).observe(onMetaChange);

    return () => {
      collab.provider.off("synced", onSynced);
      customizationsMap(collab.doc).unobserve(onMetaChange);
      setSynced(null);
      releaseCollabDoc(noteId);
    };
  }, [noteId, dispatch]);

  return synced;
}
