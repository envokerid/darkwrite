import type { ToolCallContent } from "@agentclientprotocol/sdk";
import { AcpChunkMapper } from "./acp-chunk-mapper";

const sequentialIds = () => {
  let n = 0;
  return () => `id-${++n}`;
};

/** A mapper with predictable ids and a clock that moves 5ms per read. */
const newMapper = () => {
  let time = 0;
  return AcpChunkMapper({
    generateId: sequentialIds(),
    now: () => (time += 5),
    cwd: "/work",
  });
};

const text = (value: string): ToolCallContent => ({
  type: "content",
  content: { type: "text", text: value },
});

describe("AcpChunkMapper", () => {
  it("opens one text block for consecutive message chunks", () => {
    const mapper = newMapper();
    const chunks = [
      ...mapper.handleUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "Hel" },
      }),
      ...mapper.handleUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "lo" },
      }),
      ...mapper.finish("end_turn", {}),
    ];

    expect(chunks).toEqual([
      { type: "text-start", id: "id-1" },
      { type: "text-delta", id: "id-1", delta: "Hel" },
      { type: "text-delta", id: "id-1", delta: "lo" },
      { type: "text-end", id: "id-1" },
      { type: "finish-step" },
      { type: "finish", finishReason: "stop", messageMetadata: {} },
    ]);
  });

  it("closes reasoning before text starts", () => {
    const mapper = newMapper();
    const chunks = [
      ...mapper.handleUpdate({
        sessionUpdate: "agent_thought_chunk",
        content: { type: "text", text: "thinking" },
      }),
      ...mapper.handleUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "answer" },
      }),
    ];

    expect(chunks.map((c) => c.type)).toEqual([
      "reasoning-start",
      "reasoning-delta",
      "reasoning-end",
      "text-start",
      "text-delta",
    ]);
  });

  it("announces a tool call and settles it on completion", () => {
    const mapper = newMapper();
    const started = mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "t1",
      title: "Read notes.md",
      kind: "read",
      status: "pending",
      rawInput: { path: "/notes.md" },
    });
    const done = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "t1",
      status: "completed",
      content: [text("ok")],
    });
    const late = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "t1",
      status: "completed",
    });

    expect(started.map((c) => c.type)).toEqual([
      "tool-input-start",
      "tool-input-available",
    ]);
    expect(started[0]).toMatchObject({
      toolCallId: "t1",
      toolName: "read",
      title: "Read notes.md",
      dynamic: true,
      providerExecuted: true,
    });
    expect(done).toEqual([
      {
        type: "tool-output-available",
        toolCallId: "t1",
        output: { content: [text("ok")], rawOutput: undefined },
        toolMetadata: { kind: "read" },
        providerExecuted: true,
        dynamic: true,
      },
    ]);
    expect(late).toEqual([]);
  });

  it("creates the tool part before asking for permission", () => {
    const mapper = newMapper();
    const chunks = mapper.permissionRequest(
      "a1",
      { toolCallId: "t9", title: "Run ls", kind: "execute" },
      [
        { optionId: "yes", name: "Allow", kind: "allow_once" },
        { optionId: "no", name: "Reject", kind: "reject_once" },
      ],
    );

    expect(chunks.map((c) => c.type)).toEqual([
      "tool-input-start",
      "tool-input-available",
      "tool-approval-request",
    ]);
    expect(chunks[2]).toEqual({
      type: "tool-approval-request",
      approvalId: "a1",
      toolCallId: "t9",
      reason: "Run ls",
      approvalDescriptor: {
        options: [
          { optionId: "yes", name: "Allow", kind: "allow_once" },
          { optionId: "no", name: "Reject", kind: "reject_once" },
        ],
      },
    });
  });

  it("stops re-announcing input once approval was requested", () => {
    const mapper = newMapper();
    mapper.permissionRequest("a1", { toolCallId: "t1", title: "Edit" }, []);

    expect(
      mapper.handleUpdate({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "in_progress",
      }),
    ).toEqual([]);
  });

  it("denies the tool when permission is rejected", () => {
    const mapper = newMapper();
    mapper.permissionRequest("a1", { toolCallId: "t1", title: "Edit" }, []);

    expect(mapper.permissionResponse("a1", "t1", false)).toEqual([
      {
        type: "tool-approval-response",
        approvalId: "a1",
        approved: false,
        providerExecuted: true,
      },
      { type: "tool-output-denied", toolCallId: "t1" },
    ]);
    expect(
      mapper.handleUpdate({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "failed",
      }),
    ).toEqual([]);
  });

  it("maps a cancelled turn to abort", () => {
    const mapper = newMapper();
    expect(mapper.finish("cancelled", {}).at(-1)).toEqual({
      type: "abort",
      reason: "cancelled",
    });
  });

  it("replaces the plan part in place", () => {
    const mapper = newMapper();
    expect(
      mapper.handleUpdate({
        sessionUpdate: "plan",
        entries: [{ content: "Read", priority: "high", status: "pending" }],
      }),
    ).toEqual([
      {
        type: "data-plan",
        id: "plan",
        data: {
          entries: [{ content: "Read", priority: "high", status: "pending" }],
        },
      },
    ]);
  });

  it("records how long the agent thought", () => {
    const mapper = newMapper();
    mapper.handleUpdate({
      sessionUpdate: "agent_thought_chunk",
      content: { type: "text", text: "hmm" },
    });
    expect(mapper.finish("end_turn", {})[0]).toEqual({
      type: "reasoning-end",
      id: "id-1",
      providerMetadata: { darkwrite: { durationMs: 5 } },
    });
  });

  it("reports the command and exit code of a shell call", () => {
    const mapper = newMapper();
    mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "sh",
      title: "shell",
      kind: "execute",
      rawInput: { command: "ls" },
    });
    const done = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "sh",
      status: "completed",
      content: [text("```console\na\nb\n```")],
      rawOutput: { metadata: { exit: 0 } },
    });
    expect(done).toEqual([
      {
        type: "tool-output-available",
        toolCallId: "sh",
        output: {
          content: [text("a\nb")],
          rawOutput: { metadata: { exit: 0 } },
        },
        toolMetadata: { kind: "execute", command: "ls", exitCode: 0 },
        providerExecuted: true,
        dynamic: true,
      },
    ]);
  });

  it("adds test results after a test run", () => {
    const mapper = newMapper();
    mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "t",
      title: "vitest",
      kind: "execute",
      rawInput: { command: "pnpm vitest run" },
    });
    const done = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "t",
      status: "failed",
      content: [text("✓ adds\n× breaks\n Tests  1 failed | 1 passed (2)")],
    });
    expect(done.map((c) => c.type)).toEqual([
      "tool-output-error",
      "data-testResults",
    ]);
    expect(done[1]).toMatchObject({
      id: "tests-t",
      data: { passed: 1, failed: 1 },
    });
  });

  it("turns fetched pages into sources and cites links to them", () => {
    const mapper = newMapper();
    mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "f",
      title: "webfetch",
      kind: "fetch",
      rawInput: { url: "https://example.com" },
    });
    const fetched = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "f",
      status: "completed",
      content: [text("<html>")],
    });
    expect(fetched[1]).toEqual({
      type: "source-url",
      sourceId: "id-1",
      url: "https://example.com",
      title: undefined,
    });

    mapper.handleUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "See [Example](https://example.com)." },
    });
    expect(mapper.finish("end_turn", {})[0]).toEqual({
      type: "text-end",
      id: "id-2",
      citations: [
        {
          source: {
            type: "source",
            sourceType: "url",
            id: "id-1",
            url: "https://example.com",
            title: undefined,
          },
          startIndex: 4,
          endIndex: 34,
          citedText: "Example",
        },
      ],
    });
  });

  it("reads sources from a web search filed under another kind", () => {
    // OpenCode's `websearch` tool, as captured from `opencode acp`.
    const mapper = newMapper();
    mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "s",
      title: "websearch",
      kind: "other",
      rawInput: { query: "Agent Client Protocol" },
    });
    const searched = mapper.handleUpdate({
      sessionUpdate: "tool_call_update",
      toolCallId: "s",
      status: "completed",
      content: [
        text(
          "## [Overview – Agent Client Protocol](https://agentclientprotocol.com)\n\nACP is ...",
        ),
      ],
    });
    expect(searched.filter((c) => c.type === "source-url")).toEqual([
      {
        type: "source-url",
        sourceId: "id-1",
        url: "https://agentclientprotocol.com",
        title: "Overview – Agent Client Protocol",
      },
    ]);
  });

  it("collects changed files and marks the turn as a checkpoint", () => {
    const mapper = newMapper();
    const edited = mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "e",
      title: "Edit a.md",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/work/a.md", newText: "x" }],
    });
    expect(edited.at(-1)).toEqual({
      type: "data-fileChanges",
      id: "files",
      data: {
        cwd: "/work",
        files: [
          { path: "/work/a.md", kind: "added", additions: 1, deletions: 0 },
        ],
      },
    });
    expect(mapper.finish("end_turn", {})).toContainEqual({
      type: "data-checkpoint",
      id: "checkpoint",
      data: { files: 1 },
    });
  });

  it("links subagent tool calls to their parent", () => {
    const mapper = newMapper();
    const parent = mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "task",
      title: "Explore",
      kind: "think",
      rawInput: { prompt: "look around", subagent_type: "Explore" },
      _meta: { claudeCode: { toolName: "Task" } },
    });
    const child = mapper.handleUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "read",
      title: "Read a.md",
      kind: "read",
      _meta: { claudeCode: { toolName: "Read", parentToolUseId: "task" } },
    });
    expect(parent[0]).toMatchObject({
      toolMetadata: { kind: "think", subagent: true },
    });
    expect(child[0]).toMatchObject({
      toolMetadata: { kind: "read", parentToolCallId: "task" },
    });
  });

  it("maps notices and Markdown plans", () => {
    const mapper = newMapper();
    expect(
      mapper.handleUpdate({
        sessionUpdate: "notice",
        severity: "warning",
        title: "Rate limited",
      }),
    ).toEqual([
      {
        type: "data-notice",
        id: "id-1",
        data: {
          severity: "warning",
          title: "Rate limited",
          description: undefined,
        },
      },
    ]);
    expect(
      mapper.handleUpdate({
        sessionUpdate: "plan_update",
        plan: { type: "markdown", planId: "p", content: "# Plan" },
      }),
    ).toEqual([
      {
        type: "data-plan",
        id: "plan-p",
        data: { entries: [], markdown: "# Plan" },
      },
    ]);
  });
});
