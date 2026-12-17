import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { Placeholder } from "@tiptap/extensions";
import { use, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { renderCaret, renderSelection } from "@/features/collab/lib/caret";
import { EventHelper } from "../components/event-helper";
import { FormattingHelper } from "../components/formatting-helper";
import { DarkwriteEditorContext } from "../context";
import {
  CodeBlockExtension,
  DefaultEditorExtensions,
  ImageExtension,
  VideoExtension,
} from "../extensions";
import Bubble from "../extensions/bubble-menu";
import { DragHandleExtension } from "../extensions/drag-handle";
import slashCommandExtension from "../extensions/slash-command/slash-command-extension";
import TableMenu from "../extensions/table/table-menu";

export default function useEditorBuilder() {
  const { imageUploadConfig, codeBlockIndentSize, commandItems, collab } = use(
    DarkwriteEditorContext,
  );
  const { t } = useTranslation();
  const isDragging = useRef(false);

  const placeholder = Placeholder.configure({
    includeChildren: true,
    placeholder: () => t("editor.placeholder"),
    showOnlyCurrent: true,
  });

  const extensions = useMemo(
    () => [
      ...DefaultEditorExtensions,
      ImageExtension(imageUploadConfig),
      VideoExtension,
      CodeBlockExtension(() => codeBlockIndentSize),
      slashCommandExtension.configure({
        suggestion: {
          items: () => commandItems,
        },
      }),
      placeholder,
      ...(collab
        ? [
            Collaboration.configure({ document: collab.doc }),
            CollaborationCaret.configure({
              provider: collab.provider,
              user: collab.user,
              render: renderCaret,
              selectionRender: renderSelection,
            }),
          ]
        : []),
    ],
    [imageUploadConfig, placeholder, codeBlockIndentSize, commandItems, collab],
  );

  const children = useMemo(
    () => (
      <>
        <EventHelper />
        <FormattingHelper />
        <Bubble isDragging={isDragging} />
        <DragHandleExtension isDragging={isDragging} />
        <TableMenu />
      </>
    ),
    [],
  );

  return { extensions, children };
}
