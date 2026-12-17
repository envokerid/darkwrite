import type { NoteDTO } from "@darkwrite/common";
import type { Editor } from "@tiptap/core";
import { createContext } from "react";
import type { VideoSourceResolver } from "@/components/video/video-source";
import type { CollabDoc } from "@/features/collab/lib/collab-docs";
import type { ImageExtensionConfig } from "./extensions/image/image-config";
import type { EditorContent, SlashCommandItem } from "./types";

export interface IDarkwriteEditorContext {
  notes?: NoteDTO[];
  onContentChange: (newContent: EditorContent) => void;
  onUpdate?: (editor: Editor) => void;
  onCreate?: (editor: Editor) => void;
  onNavigateToNote?: (noteId: string) => void;
  commandItems: SlashCommandItem[];
  codeBlockIndentSize: number;
  embedSourceResolver: (id: string) => Promise<string>;
  /** Without one, videos play their original file. */
  videoSourceResolver?: VideoSourceResolver;
  imageUploadConfig: ImageExtensionConfig;
  noteId: string;
  showTextDirectionControls?: boolean;
  openFilesOnDoubleClick?: boolean;
  /** The note's shared document. The editor binds to it for live editing,
   * and then ignores `content`. */
  collab?: CollabDoc | null;
}

export const DarkwriteEditorContext = createContext<IDarkwriteEditorContext>({
  onContentChange: () => {},
  commandItems: [],
  codeBlockIndentSize: 4,
  embedSourceResolver: () => new Promise(() => ""),
  imageUploadConfig: {} as ImageExtensionConfig,
  noteId: "",
});
