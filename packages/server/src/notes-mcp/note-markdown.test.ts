import { describe, expect, it } from "vitest";
import { embedNode, NoteMarkdown } from "./note-markdown";

describe("NoteMarkdown", () => {
  const markdown = NoteMarkdown();

  it("keeps image and video embeds through Markdown", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Look:" }] },
        embedNode("img-1", "image/png"),
        embedNode("vid-1", "video/mp4"),
      ],
    };

    const text = markdown.toMarkdown(doc);
    expect(text).toContain("![](embed://img-1)");
    expect(text).toContain("![video](embed://vid-1)");

    const back = markdown.fromMarkdown(text);
    expect(back.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Look:" }] },
      expect.objectContaining({
        type: "dwimage",
        attrs: expect.objectContaining({ embedId: "img-1" }),
      }),
      expect.objectContaining({
        type: "dwvideo",
        attrs: expect.objectContaining({ embedId: "vid-1" }),
      }),
    ]);
  });
});
