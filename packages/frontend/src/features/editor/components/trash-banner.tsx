import { Undo2 } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { OynaButton } from "@/components/ui";
import { MinimalCard } from "@/components/ui/minimal-card";
import { useNoteById } from "@/features/note/hooks/use-note-by-id";
import {
  restoreFailToast,
  restoreSuccessToast,
} from "@/features/note/note.toast";
import { restoreFromTrash } from "@/features/note/store/note.thunk";
import { useAppDispatch } from "@/features/store/hooks";
import { EditorContext } from "../store/editor-context";

export default function TrashBanner() {
  const { t } = useTranslation();
  const { noteId } = use(EditorContext);
  const { note } = useNoteById(noteId);
  const dispatch = useAppDispatch();
  if (!note?.isTrashed) return <></>;

  return (
    <MinimalCard className="grid grid-cols-[1fr_auto] font-ui p-2 pl-4 items-center">
      {t("editor.cover.trashWarning")}
      <OynaButton
        onClick={() =>
          dispatch(restoreFromTrash(noteId))
            .andTee(restoreSuccessToast)
            .orTee(restoreFailToast)
        }
        variant="soft"
        className="w-fit"
      >
        <Undo2 />
        {t("sidebar.trash.restore")}
      </OynaButton>
    </MinimalCard>
  );
}
