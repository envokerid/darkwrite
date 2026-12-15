import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  CONTENT_FIELD,
  readTiptapJSON,
  type TiptapJSON,
  writeTiptapJSON,
} from "./tiptap-yjs";

const roundTrip = (doc: TiptapJSON) => {
  const ydoc = new Y.Doc();
  const fragment = ydoc.getXmlFragment(CONTENT_FIELD);
  writeTiptapJSON(fragment, doc);
  // through the wire format too, as a reconnecting editor would see it
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
  return readTiptapJSON(copy.getXmlFragment(CONTENT_FIELD));
};

describe("TipTap JSON in Yjs", () => {
  it("keeps nodes, attributes, marks and mixed text runs", () => {
    const doc: TiptapJSON = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Plan" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ship " },
            { type: "text", text: "today", marks: [{ type: "bold" }] },
            {
              type: "text",
              text: " docs",
              marks: [
                { type: "link", attrs: { href: "https://darkwrite.app" } },
                { type: "italic" },
              ],
            },
          ],
        },
        {
          type: "image",
          attrs: { src: "embed://abc", alt: "Chart" },
        },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: true },
              content: [
                { type: "paragraph", content: [{ type: "text", text: "a" }] },
              ],
            },
          ],
        },
      ],
    };

    expect(roundTrip(doc)).toEqual(doc);
  });

  it("drops null attributes, which the editor fills with defaults", () => {
    const result = roundTrip({
      type: "doc",
      content: [{ type: "codeBlock", attrs: { language: null } }],
    });

    expect(result).toEqual({ type: "doc", content: [{ type: "codeBlock" }] });
  });

  it("replaces earlier content when written again", () => {
    const ydoc = new Y.Doc();
    const fragment = ydoc.getXmlFragment(CONTENT_FIELD);
    const paragraph = (text: string): TiptapJSON => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    writeTiptapJSON(fragment, paragraph("old"));
    writeTiptapJSON(fragment, paragraph("new"));

    expect(readTiptapJSON(fragment)).toEqual(paragraph("new"));
  });
});
