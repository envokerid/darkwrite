import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatConfigOption, DarkwriteChatMessage } from "@darkwrite/common";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveAttachments } from "./chat-attachments";
import {
  configChangesOf,
  configOptionsOf,
  promptBlocksOf,
  transcriptOf,
} from "./chat-prompt";

const MODEL: ChatConfigOption = {
  id: "model",
  name: "Model",
  category: "model",
  type: "select",
  currentValue: "glm-4.6",
  options: [
    { value: "glm-4.6", name: "GLM 4.6" },
    { value: "glm-5", name: "GLM 5" },
  ],
};

describe("configOptionsOf", () => {
  it("flattens grouped select options", () => {
    const [option] = configOptionsOf([
      {
        id: "model",
        name: "Model",
        type: "select",
        currentValue: "a",
        options: [
          { group: "zai", name: "Z.ai", options: [{ value: "a", name: "A" }] },
        ],
      },
    ]);
    expect(option).toEqual({
      id: "model",
      name: "Model",
      description: undefined,
      category: null,
      type: "select",
      currentValue: "a",
      options: [
        { value: "a", name: "A", description: undefined, group: "Z.ai" },
      ],
    });
  });
});

describe("configChangesOf", () => {
  it("returns only values that differ and that the agent offers", () => {
    expect(configChangesOf([MODEL], { model: "glm-5" })).toEqual([
      ["model", "glm-5"],
    ]);
    expect(configChangesOf([MODEL], { model: "glm-4.6" })).toEqual([]);
    expect(configChangesOf([MODEL], { model: "gpt-5" })).toEqual([]);
    expect(configChangesOf([MODEL], { effort: "high" })).toEqual([]);
  });
});

describe("transcriptOf", () => {
  it("renders the conversation so far", () => {
    expect(
      transcriptOf([
        { id: "1", role: "user", text: "Hi" },
        { id: "2", role: "assistant", text: " " },
        { id: "3", role: "assistant", text: "Hello" },
      ]),
    ).toContain("User: Hi\n\nAssistant: Hello");
    expect(transcriptOf([])).toBeNull();
    // a message can be only a picture
    expect(
      transcriptOf(
        [{ id: "1", role: "user", text: "" }],
        new Map([["1", ["/chat/attachments/image.png"]]]),
      ),
    ).toContain("User: [Attached: /chat/attachments/image.png]");
  });
});

describe("promptBlocksOf", () => {
  const message = (url: string, mediaType: string): DarkwriteChatMessage => ({
    id: "m",
    role: "user",
    parts: [
      { type: "text", text: "Look" },
      { type: "file", url, mediaType, filename: "a.txt" },
    ],
  });
  const textFile = `data:text/plain;base64,${btoa("hello")}`;

  it("embeds text files for agents that take files", () => {
    expect(
      promptBlocksOf(
        message(textFile, "text/plain"),
        { images: true, files: true },
        ["/chat/attachments/a.txt"],
      )[1],
    ).toEqual({
      type: "resource",
      resource: {
        uri: "file:///chat/attachments/a.txt",
        mimeType: "text/plain",
        text: "hello",
      },
    });
  });

  it("inlines text files otherwise", () => {
    expect(
      promptBlocksOf(
        message(textFile, "text/plain"),
        { images: false, files: false },
        ["/chat/attachments/a.txt"],
      )[1],
    ).toEqual({ type: "text", text: '<file name="a.txt">\nhello\n</file>' });
  });

  it("sends images as image blocks and says where they are saved", () => {
    const blocks = promptBlocksOf(
      message("data:image/png;base64,AAA", "image/png"),
      { images: true, files: false },
      ["/chat/attachments/image.png"],
    );
    expect(blocks[1]).toMatchObject({
      type: "image",
      mimeType: "image/png",
      data: "AAA",
    });
    expect(blocks[2]).toMatchObject({
      text: expect.stringContaining("\n/chat/attachments/image.png\n"),
    });
  });
});

describe("saveAttachments", () => {
  let cwd: string;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "dw-chat-"));
  });
  afterEach(() => rm(cwd, { recursive: true, force: true }));

  const attached = (...files: [name: string, contents: string][]) =>
    saveAttachments(cwd, {
      id: "m",
      role: "user",
      parts: files.map(([filename, contents]) => ({
        type: "file",
        mediaType: "image/png",
        filename,
        url: `data:image/png;base64,${btoa(contents)}`,
      })),
    }).then((result) => result._unsafeUnwrap());

  it("keeps every file, even with the same name", async () => {
    const image = join(cwd, "attachments/image.png");
    const second = join(cwd, "attachments/image-2.png");
    const paths = await attached(["image.png", "one"], ["image.png", "two"]);
    expect(paths).toEqual([image, second]);
    expect(await readFile(second, "utf8")).toBe("two");

    // sending the message again reuses the files
    expect(await attached(["image.png", "one"], ["image.png", "two"])).toEqual([
      image,
      second,
    ]);

    // the agent's edits survive
    await writeFile(image, "edited");
    expect(await attached(["image.png", "one"])).toEqual([
      join(cwd, "attachments/image-3.png"),
    ]);
    expect(await readFile(image, "utf8")).toBe("edited");
  });

  it("stays inside the attachments folder", async () => {
    expect(await attached(["../../evil.png", "x"], ["..", "y"])).toEqual([
      join(cwd, "attachments/evil.png"),
      join(cwd, "attachments/attachment.png"),
    ]);
  });
});
