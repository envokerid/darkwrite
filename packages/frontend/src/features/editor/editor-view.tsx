import { use } from "react";
import { DarkwriteAPIClient } from "@/api/api-client";
import { resolveServerVideoSource } from "@/components/video/video-source";
import { useLocalStore } from "@/context/local-state";
import { useCollabDoc } from "@/features/collab/hooks/use-collab-doc";
import { useNoteFromURL } from "@/features/note/hooks/use-note-from-url";
import { navigateToNote } from "../navigation/navigator";
import { useEditorSettings } from "../settings/hooks/use-settings";
import { useAppSelector } from "../store/hooks";
import DarkwriteEditor from ".";
import { EditorErrorBoundary } from "./components/editor-error-boundary";
import ConstrainedWidth from "./constrained-width";
import { useSlashCommand } from "./extensions";
import EditorHeader from "./header";
import { useDocumentById } from "./hooks/use-document";
import { useEditorOptions, useEditorView } from "./hooks/use-editor-options";
import { EditorContext } from "./store/editor-context";
import {
  selectEditorContent,
  selectEditorCustomizations,
} from "./store/editor-selectors";

export function EditorViewRouteHandler() {
  const noteId = useNoteFromURL();
  const { document } = useDocumentById(noteId ?? "");
  if (!noteId) return null;
  return (
    document && <EditorView key={`editor-root-${noteId}`} noteId={noteId} />
  );
}

export function EditorViewport({
  unconstrainedWidth,
  onNavigate,
}: {
  unconstrainedWidth?: boolean;
  onNavigate?: (id: string) => void;
}) {
  const { noteId } = use(EditorContext);

  const options = useEditorOptions();
  const customizations = useAppSelector((s) =>
    selectEditorCustomizations(s, noteId),
  );
  const content = useAppSelector((s) => selectEditorContent(s, noteId));
  const settings = useEditorSettings();
  const { items } = useSlashCommand(options.imageConfig);
  const collab = useCollabDoc(noteId);
  if (!content || !customizations || !collab) return null;
  return (
    <EditorErrorBoundary>
      <ConstrainedWidth
        fill={customizations?.widePage}
        noConstrain={unconstrainedWidth}
      >
        <DarkwriteEditor
          content={content}
          collab={collab}
          noteId={noteId}
          commandItems={items}
          onContentChange={options.handleContentChange}
          onUpdate={options.onUpdate}
          onCreate={options.onCreate}
          imageUploadConfig={options.imageConfig}
          showTextDirectionControls={settings.showTextDirectionControls}
          openFilesOnDoubleClick={settings.openFilesOnDoubleClick}
          codeBlockIndentSize={settings.codeIndentSize}
          embedSourceResolver={async (id) =>
            DarkwriteAPIClient.server.embedUrl(id)
          }
          videoSourceResolver={resolveServerVideoSource}
          key={noteId}
          onNavigateToNote={onNavigate ?? navigateToNote}
        />
      </ConstrainedWidth>
    </EditorErrorBoundary>
  );
}

export function EditorView({ noteId }: { noteId: string }) {
  const spellcheck = useLocalStore((s) => s.useSpellcheck);
  const { style } = useEditorView(noteId, true);

  return (
    <div
      data-editor-boundary="true"
      className="flex items-center flex-col px-4 md:px-16 editor-fade-in min-h-full relative gap-2"
      style={style}
      spellCheck={spellcheck}
    >
      <EditorHeader />
      <EditorViewport />
    </div>
  );
}
