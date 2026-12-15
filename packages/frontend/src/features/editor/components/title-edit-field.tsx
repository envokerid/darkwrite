import { cleanNoteTitle } from "@darkwrite/common";
import { use, useRef } from "react";
import { useTranslation } from "react-i18next";
import DynamicTextarea from "@/components/dynamic-textarea";
import { EditorContext } from "@/features/editor/store/editor-context";
import { selectNoteTitle } from "@/features/note/store/note-selectors";
import { useTitleUpdater } from "@/features/note/store/update-note";
import { useAppSelector } from "@/features/store/hooks";
import { emitEditorEvent } from "../event/editor-bus";
import { EditorEventType } from "../event/types";
import { UtilityNodes } from "../node-types";

export function TitleEditField() {
  const { noteId, instanceId } = use(EditorContext);
  const titleUpdater = useTitleUpdater(noteId);
  const title = useAppSelector((s) => selectNoteTitle(s, noteId));
  const { t } = useTranslation();
  // a title that differs from what was typed here came from elsewhere
  const typed = useRef(title);

  return (
    <DynamicTextarea
      className="text-4xl font-semibold box-border h-auto overflow-hidden resize-none grow outline-hidden block"
      defaultValue={title}
      externalValue={title === typed.current ? undefined : title}
      preventNewline
      placeholder={t("defaults.pageTitle")}
      autoFocus
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          emitEditorEvent({
            noteId,
            type: EditorEventType.INSERT_CONTENT,
            payload: {
              position: 0,
              content: UtilityNodes.EmptyParagraph,
            },
            targetInstanceId: instanceId,
          });
          emitEditorEvent({
            noteId,
            type: EditorEventType.FOCUS,
            targetInstanceId: instanceId,
          });
        }
      }}
      onValueChange={(val) => {
        typed.current = cleanNoteTitle(val);
        titleUpdater.update(typed.current);
      }}
    />
  );
}
