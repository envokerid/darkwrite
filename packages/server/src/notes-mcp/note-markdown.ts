import type { JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/** Converts note documents to Markdown and back for agents. It knows the
 * common blocks; app-only blocks such as file links are left out of the
 * Markdown. */
export function NoteMarkdown() {
  const manager = new MarkdownManager({
    extensions: [StarterKit, Image, TableKit, TaskList, TaskItem],
    indentation: { style: "space", size: 2 },
  });

  const toMarkdown = (doc: JSONContent) =>
    doc.content?.length
      ? manager.serialize({ type: "doc", content: doc.content }).trim()
      : "";

  const fromMarkdown = (markdown: string): JSONContent =>
    markdown.trim() === ""
      ? { type: "doc", content: [] }
      : manager.parse(markdown);

  return { toMarkdown, fromMarkdown };
}

export type INoteMarkdown = ReturnType<typeof NoteMarkdown>;
