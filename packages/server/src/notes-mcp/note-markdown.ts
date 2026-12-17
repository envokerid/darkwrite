import { getEmbedUrl } from "@darkwrite/common";
import { type JSONContent, Node } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/** Node names of the editor's embed blocks. */
export const IMAGE_NODE = "dwimage";
export const VIDEO_NODE = "dwvideo";

/** The alt text that marks an embed as a video in Markdown. */
const VIDEO_ALT = "video";
const EMBED_PREFIX = getEmbedUrl("");

const embedIdOf = (src: unknown) =>
  typeof src === "string" && src.startsWith(EMBED_PREFIX)
    ? src.slice(EMBED_PREFIX.length)
    : null;

/** An image or video block showing an embed. */
export const embedNode = (embedId: string, mediaType: string): JSONContent => ({
  type: mediaType.startsWith("video/") ? VIDEO_NODE : IMAGE_NODE,
  attrs: { src: getEmbedUrl(embedId), embedId },
});

/** Images as the editor stores them. In Markdown they are
 * `![alt](embed://<id>)`, which agents can pass back as references. */
const DarkwriteImage = Image.extend({
  name: IMAGE_NODE,
  markdownTokenName: "image",
  addAttributes() {
    return {
      ...this.parent?.(),
      embedId: { default: null },
      widthPercent: { default: 100 },
    };
  },
  parseMarkdown: (token, helpers) =>
    helpers.createNode(token.text === VIDEO_ALT ? VIDEO_NODE : IMAGE_NODE, {
      src: token.href,
      embedId: embedIdOf(token.href),
      ...(token.text === VIDEO_ALT ? {} : { alt: token.text || null }),
    }),
});

/** Videos, written in Markdown as `![video](embed://<id>)`. */
const DarkwriteVideo = Node.create({
  name: VIDEO_NODE,
  group: "block",
  atom: true,
  addAttributes() {
    return { src: { default: null }, embedId: { default: null } };
  },
  renderMarkdown: (node) => `![${VIDEO_ALT}](${node.attrs?.src ?? ""})`,
});

const isEmbed = (node: JSONContent) =>
  node.type === IMAGE_NODE || node.type === VIDEO_NODE;

/** Markdown puts images inside paragraphs, but the editor's embeds are
 * blocks of their own. Lifts them out, keeping the text around them. */
const liftEmbeds = (nodes: JSONContent[]): JSONContent[] =>
  nodes.flatMap((node) => {
    if (node.type !== "paragraph" || !node.content?.some(isEmbed))
      return [{ ...node, content: node.content && liftEmbeds(node.content) }];
    const blocks: JSONContent[] = [];
    let run: JSONContent[] = [];
    const flush = () => {
      const text = run.filter((n) => n.type !== "hardBreak" && n.text?.trim());
      if (text.length > 0) blocks.push({ ...node, content: run });
      run = [];
    };
    for (const child of node.content) {
      if (isEmbed(child)) {
        flush();
        blocks.push(child);
      } else run.push(child);
    }
    flush();
    return blocks;
  });

/** Converts note documents to Markdown and back for agents. It knows the
 * common blocks; app-only blocks such as file links are left out of the
 * Markdown. */
export function NoteMarkdown() {
  const manager = new MarkdownManager({
    extensions: [
      StarterKit,
      DarkwriteImage,
      DarkwriteVideo,
      TableKit,
      TaskList,
      TaskItem,
    ],
    indentation: { style: "space", size: 2 },
  });

  const toMarkdown = (doc: JSONContent) =>
    doc.content?.length
      ? manager.serialize({ type: "doc", content: doc.content }).trim()
      : "";

  const fromMarkdown = (markdown: string): JSONContent => {
    if (markdown.trim() === "") return { type: "doc", content: [] };
    const doc = manager.parse(markdown);
    return { ...doc, content: liftEmbeds(doc.content ?? []) };
  };

  return { toMarkdown, fromMarkdown };
}

export type INoteMarkdown = ReturnType<typeof NoteMarkdown>;
