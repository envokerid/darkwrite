import type { ToolCallContent } from "@agentclientprotocol/sdk";
import { describe, expect, it } from "vitest";
import {
  commandOf,
  exitCodeOf,
  fileChangesOf,
  isSubagentTool,
  isWebTool,
  mergeFileChanges,
  parentToolCallIdOf,
  sourcesOf,
  terminalOutputOf,
} from "./tool-insights";

const text = (value: string): ToolCallContent => ({
  type: "content",
  content: { type: "text", text: value },
});

describe("commandOf", () => {
  it("reads the command of a shell call", () => {
    expect(commandOf("execute", { command: "ls -la" }, "shell")).toBe("ls -la");
    expect(commandOf("execute", { command: ["git", "status"] }, "x")).toBe(
      "git status",
    );
  });

  it("falls back to the title, and ignores other kinds", () => {
    expect(commandOf("execute", {}, "npm test")).toBe("npm test");
    expect(commandOf("read", { command: "ls" }, "x")).toBeUndefined();
  });
});

describe("terminalOutputOf", () => {
  it("strips a Markdown fence around the output", () => {
    expect(terminalOutputOf("```console\nhello\nworld\n```")).toBe(
      "hello\nworld",
    );
    expect(terminalOutputOf("plain output")).toBe("plain output");
  });
});

describe("exitCodeOf", () => {
  it("reads OpenCode's exit metadata", () => {
    expect(exitCodeOf("completed", { metadata: { exit: 2 } }, "")).toBe(2);
  });

  it("reads Claude's exit line on failure", () => {
    expect(exitCodeOf("failed", undefined, "Exit code 127\nnot found")).toBe(
      127,
    );
  });

  it("assumes success for completed calls without a code", () => {
    expect(exitCodeOf("completed", undefined, "ok")).toBe(0);
    expect(exitCodeOf("failed", undefined, "denied")).toBeUndefined();
  });
});

describe("sourcesOf", () => {
  it("takes the fetched URL", () => {
    expect(
      sourcesOf({
        web: true,
        rawInput: { url: "https://example.com" },
        output: "<html>",
      }),
    ).toEqual([{ url: "https://example.com", title: undefined }]);
  });

  it("reads search hits in the formats agents use", () => {
    const output = [
      "Vitest (https://vitest.dev)",
      "- [Vite](https://vite.dev)",
      "Title: AI SDK",
      "URL: https://ai-sdk.dev",
    ].join("\n");
    expect(sourcesOf({ web: true, rawInput: { query: "x" }, output })).toEqual([
      { url: "https://vitest.dev", title: "Vitest" },
      { url: "https://vite.dev", title: "Vite" },
      { url: "https://ai-sdk.dev", title: "AI SDK" },
    ]);
  });

  it("ignores tools that do not read the web", () => {
    expect(
      sourcesOf({
        web: false,
        rawInput: { url: "https://example.com" },
        output: "",
      }),
    ).toEqual([]);
  });
});

describe("isWebTool", () => {
  it("knows web tools by kind or by name", () => {
    expect(isWebTool("fetch", ["anything"])).toBe(true);
    expect(isWebTool("other", ["websearch"])).toBe(true);
    expect(isWebTool("other", ["WebSearch"])).toBe(true);
    expect(isWebTool(null, ["web_fetch"])).toBe(true);
    expect(isWebTool("read", ["Read", "read notes.md"])).toBe(false);
  });
});

describe("fileChangesOf", () => {
  it("counts the lines a diff changed", () => {
    const changes = fileChangesOf(
      "edit",
      [
        {
          type: "diff",
          path: "/a.ts",
          oldText: "a\nb\nc",
          newText: "a\nB\nc\nd",
        },
      ],
      [],
    );
    expect(changes).toEqual([
      { path: "/a.ts", kind: "modified", additions: 2, deletions: 1 },
    ]);
  });

  it("marks a diff without old text as added", () => {
    const [change] = fileChangesOf(
      "edit",
      [{ type: "diff", path: "/new.md", newText: "x\ny" }],
      [],
    );
    expect(change).toMatchObject({ kind: "added", additions: 2 });
  });

  it("reads deletes and moves from locations", () => {
    expect(fileChangesOf("delete", [], [{ path: "/gone" }])).toEqual([
      { path: "/gone", kind: "deleted", additions: 0, deletions: 0 },
    ]);
    expect(
      fileChangesOf("move", [text("ok")], [{ path: "/a" }, { path: "/b" }]),
    ).toEqual([{ path: "/b", kind: "moved", additions: 0, deletions: 0 }]);
  });

  it("merges changes to the same file", () => {
    const merged = mergeFileChanges(
      [{ path: "/a", kind: "added", additions: 3, deletions: 0 }],
      [
        { path: "/a", kind: "modified", additions: 1, deletions: 1 },
        { path: "/b", kind: "modified", additions: 1, deletions: 0 },
      ],
    );
    expect(merged).toEqual([
      { path: "/a", kind: "added", additions: 4, deletions: 1 },
      { path: "/b", kind: "modified", additions: 1, deletions: 0 },
    ]);
  });
});

describe("subagents", () => {
  it("recognises subagent tools", () => {
    expect(isSubagentTool("Task", { prompt: "go", subagent_type: "x" })).toBe(
      true,
    );
    expect(isSubagentTool("subagent", { agent: "explore", prompt: "go" })).toBe(
      true,
    );
    expect(isSubagentTool("TaskCreate", { subject: "x" })).toBe(false);
  });

  it("reads Claude's parent tool use id", () => {
    expect(
      parentToolCallIdOf({ claudeCode: { parentToolUseId: "toolu_1" } }),
    ).toBe("toolu_1");
    expect(parentToolCallIdOf(undefined)).toBeUndefined();
  });
});
