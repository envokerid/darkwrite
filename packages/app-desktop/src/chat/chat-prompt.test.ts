import type { ChatConfigOption, DarkwriteChatMessage } from "@darkwrite/common";
import { describe, expect, it } from "vitest";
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
      promptBlocksOf(message(textFile, "text/plain"), {
        images: true,
        files: true,
      })[1],
    ).toEqual({
      type: "resource",
      resource: { uri: "file:///a.txt", mimeType: "text/plain", text: "hello" },
    });
  });

  it("inlines text files otherwise", () => {
    expect(
      promptBlocksOf(message(textFile, "text/plain"), {
        images: false,
        files: false,
      })[1],
    ).toEqual({ type: "text", text: '<file name="a.txt">\nhello\n</file>' });
  });

  it("sends images as image blocks", () => {
    expect(
      promptBlocksOf(message("data:image/png;base64,AAA", "image/png"), {
        images: true,
        files: false,
      })[1],
    ).toMatchObject({ type: "image", mimeType: "image/png", data: "AAA" });
  });
});
