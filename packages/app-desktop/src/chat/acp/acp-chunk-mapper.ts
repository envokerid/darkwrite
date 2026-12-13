import type {
  PermissionOption,
  PlanEntry,
  SessionUpdate,
  StopReason,
  ToolCall,
  ToolCallContent,
  ToolCallLocation,
  ToolCallStatus,
  ToolCallUpdate,
  ToolKind,
} from "@agentclientprotocol/sdk";
import type {
  ChatFileChange,
  ChatMessageMetadata,
  ChatPermissionDescriptor,
  ChatPlanEntry,
  ChatToolMetadata,
  DarkwriteChatChunk,
} from "@darkwrite/common";
import { parseTestOutput } from "./test-output-parser";
import {
  commandOf,
  contentText,
  exitCodeOf,
  fileChangesOf,
  isSubagentTool,
  isWebTool,
  mergeFileChanges,
  parentToolCallIdOf,
  sourcesOf,
  terminalOutputOf,
} from "./tool-insights";

/** What the renderer receives as a tool part's `input`. */
export interface AcpToolInput {
  kind: ToolKind | null;
  rawInput: unknown;
  content: ToolCallContent[];
  locations: ToolCallLocation[];
}

/** What the renderer receives as a tool part's `output`. */
export interface AcpToolOutput {
  content: ToolCallContent[];
  rawOutput: unknown;
}

type ToolState = {
  toolName: string;
  title: string;
  kind: ToolKind | null;
  status: ToolCallStatus;
  rawInput: unknown;
  rawOutput: unknown;
  content: ToolCallContent[];
  locations: ToolCallLocation[];
  parentToolCallId: string | undefined;
  /** Set once approval was requested. The renderer's tool part leaves the
   * input states then, so input updates must not be re-sent. */
  approvalRequested: boolean;
  settled: boolean;
};

type OpenBlock = {
  kind: "text" | "reasoning";
  id: string;
  startedAt: number;
  text: string;
};

type TurnSource = { id: string; url: string; title?: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Claude's adapter carries the real tool name in `_meta.claudeCode`. */
function metaToolName(meta: unknown): string | undefined {
  if (!isRecord(meta)) return undefined;
  const claude = meta.claudeCode;
  if (!isRecord(claude)) return undefined;
  return typeof claude.toolName === "string" ? claude.toolName : undefined;
}

const finishReasonOf = (stopReason: Exclude<StopReason, "cancelled">) => {
  switch (stopReason) {
    case "end_turn":
      return "stop";
    case "max_tokens":
      return "length";
    case "refusal":
      return "content-filter";
    case "max_turn_requests":
      return "other";
  }
};

const planEntriesOf = (entries: PlanEntry[]): ChatPlanEntry[] =>
  entries.map(({ content, priority, status }) => ({
    content,
    priority,
    status,
  }));

const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;

const noticeSeverityOf = (severity: string) =>
  severity === "warning" || severity === "error" ? severity : "info";

/** Turns the ACP updates of one prompt turn into AI SDK UI message chunks.
 * One mapper is created per turn; it tracks the open text block and every
 * tool call it has announced, so chunks always arrive in an order `useChat`
 * accepts. Along the way it derives what the chat shows beside the tool
 * calls: web sources and citations, test results and changed files. */
export function AcpChunkMapper(options: {
  generateId: () => string;
  now?: () => number;
  /** The folder the agent works in. Changed files are shown relative to it. */
  cwd: string;
}) {
  const { generateId, cwd } = options;
  const now = options.now ?? Date.now;
  let open: OpenBlock | null = null;
  const tools = new Map<string, ToolState>();
  const sources = new Map<string, TurnSource>();
  let fileChanges: ChatFileChange[] = [];

  /** Links in the text that point at a page a tool read this turn. */
  const citationsOf = (text: string) =>
    [...text.matchAll(MARKDOWN_LINK)].flatMap((link) => {
      const source = sources.get(link[2]);
      if (!source || link.index === undefined) return [];
      return [
        {
          source: {
            type: "source" as const,
            sourceType: "url" as const,
            id: source.id,
            url: source.url,
            title: source.title,
          },
          startIndex: link.index,
          endIndex: link.index + link[0].length,
          citedText: link[1],
        },
      ];
    });

  const closeOpen = (): DarkwriteChatChunk[] => {
    if (!open) return [];
    const block = open;
    open = null;
    if (block.kind === "reasoning")
      return [
        {
          type: "reasoning-end",
          id: block.id,
          providerMetadata: {
            darkwrite: { durationMs: now() - block.startedAt },
          },
        },
      ];
    const citations = citationsOf(block.text);
    return [
      citations.length > 0
        ? { type: "text-end", id: block.id, citations }
        : { type: "text-end", id: block.id },
    ];
  };

  const appendText = (
    kind: OpenBlock["kind"],
    delta: string,
  ): DarkwriteChatChunk[] => {
    const chunks: DarkwriteChatChunk[] = [];
    let block = open;
    if (block?.kind !== kind) {
      chunks.push(...closeOpen());
      block = { kind, id: generateId(), startedAt: now(), text: "" };
      open = block;
      chunks.push(
        kind === "text"
          ? { type: "text-start", id: block.id }
          : { type: "reasoning-start", id: block.id },
      );
    }
    block.text += delta;
    chunks.push(
      kind === "text"
        ? { type: "text-delta", id: block.id, delta }
        : { type: "reasoning-delta", id: block.id, delta },
    );
    return chunks;
  };

  const inputOf = (tool: ToolState): AcpToolInput => ({
    kind: tool.kind,
    rawInput: tool.rawInput,
    content: tool.content,
    locations: tool.locations,
  });

  const metadataOf = (tool: ToolState): ChatToolMetadata => {
    const metadata: ChatToolMetadata = { kind: tool.kind };
    if (isSubagentTool(tool.toolName, tool.rawInput)) metadata.subagent = true;
    if (tool.parentToolCallId)
      metadata.parentToolCallId = tool.parentToolCallId;
    const command = commandOf(tool.kind, tool.rawInput, tool.title);
    if (command) metadata.command = command;
    if (command && tool.settled) {
      const output = terminalOutputOf(contentText(tool.content));
      const exitCode = exitCodeOf(tool.status, tool.rawOutput, output);
      if (exitCode !== undefined) metadata.exitCode = exitCode;
    }
    return metadata;
  };

  const announceInput = (
    toolCallId: string,
    tool: ToolState,
  ): DarkwriteChatChunk => ({
    type: "tool-input-available",
    toolCallId,
    toolName: tool.toolName,
    title: tool.title,
    input: inputOf(tool),
    toolMetadata: metadataOf(tool),
    providerExecuted: true,
    dynamic: true,
  });

  /** Shell output reads better without the fence some agents add. */
  const outputContentOf = (tool: ToolState): ToolCallContent[] => {
    if (tool.kind !== "execute") return tool.content;
    return tool.content.map((c) =>
      c.type === "content" && c.content.type === "text"
        ? {
            ...c,
            content: { ...c.content, text: terminalOutputOf(c.content.text) },
          }
        : c,
    );
  };

  /** What a finished tool call adds beside its own part. */
  const insightsOf = (
    toolCallId: string,
    tool: ToolState,
  ): DarkwriteChatChunk[] => {
    const chunks: DarkwriteChatChunk[] = [];
    const text = contentText(tool.content);

    const web = isWebTool(tool.kind, [tool.toolName, tool.title]);
    for (const source of sourcesOf({
      web,
      rawInput: tool.rawInput,
      output: text,
    })) {
      if (sources.has(source.url)) continue;
      const id = generateId();
      sources.set(source.url, { id, ...source });
      chunks.push({
        type: "source-url",
        sourceId: id,
        url: source.url,
        title: source.title,
      });
    }

    const command = commandOf(tool.kind, tool.rawInput, tool.title);
    const tests = command
      ? parseTestOutput(command, terminalOutputOf(text))
      : null;
    if (tests)
      chunks.push({
        type: "data-testResults",
        id: `tests-${toolCallId}`,
        data: tests,
      });

    if (tool.status === "completed") {
      const changed = fileChangesOf(tool.kind, tool.content, tool.locations);
      if (changed.length > 0) {
        fileChanges = mergeFileChanges(fileChanges, changed);
        chunks.push({
          type: "data-fileChanges",
          id: "files",
          data: { cwd, files: fileChanges },
        });
      }
    }
    return chunks;
  };

  const settle = (
    toolCallId: string,
    tool: ToolState,
  ): DarkwriteChatChunk[] => {
    if (tool.settled) return [];
    if (tool.status === "completed") {
      tool.settled = true;
      const output: AcpToolOutput = {
        content: outputContentOf(tool),
        rawOutput: tool.rawOutput,
      };
      return [
        {
          type: "tool-output-available",
          toolCallId,
          output,
          toolMetadata: metadataOf(tool),
          providerExecuted: true,
          dynamic: true,
        },
        ...insightsOf(toolCallId, tool),
      ];
    }
    if (tool.status === "failed") {
      tool.settled = true;
      const text = contentText(tool.content);
      return [
        {
          type: "tool-output-error",
          toolCallId,
          errorText:
            (tool.kind === "execute" ? terminalOutputOf(text) : text) ||
            "The tool call failed.",
          toolMetadata: metadataOf(tool),
          providerExecuted: true,
          dynamic: true,
        },
        ...insightsOf(toolCallId, tool),
      ];
    }
    return [];
  };

  const startTool = (call: ToolCall | ToolCallUpdate): DarkwriteChatChunk[] => {
    const tool: ToolState = {
      toolName: metaToolName(call._meta) ?? call.name ?? call.kind ?? "tool",
      title: call.title ?? call.name ?? "Tool",
      kind: call.kind ?? null,
      status: call.status ?? "pending",
      rawInput: call.rawInput ?? {},
      rawOutput: call.rawOutput,
      content: call.content ?? [],
      locations: call.locations ?? [],
      parentToolCallId: parentToolCallIdOf(call._meta),
      approvalRequested: false,
      settled: false,
    };
    tools.set(call.toolCallId, tool);
    return [
      ...closeOpen(),
      {
        type: "tool-input-start",
        toolCallId: call.toolCallId,
        toolName: tool.toolName,
        title: tool.title,
        toolMetadata: metadataOf(tool),
        providerExecuted: true,
        dynamic: true,
      },
      announceInput(call.toolCallId, tool),
      ...settle(call.toolCallId, tool),
    ];
  };

  const updateTool = (update: ToolCallUpdate): DarkwriteChatChunk[] => {
    const tool = tools.get(update.toolCallId);
    if (!tool) return startTool(update);
    if (tool.settled) return [];

    // ACP replaces content and locations rather than appending to them.
    if (update.title) tool.title = update.title;
    if (update.kind) tool.kind = update.kind;
    if (update.status) tool.status = update.status;
    if (update.content) tool.content = update.content;
    if (update.locations) tool.locations = update.locations;
    if (update.rawInput !== undefined) tool.rawInput = update.rawInput;
    if (update.rawOutput !== undefined) tool.rawOutput = update.rawOutput;
    tool.parentToolCallId ??= parentToolCallIdOf(update._meta);

    const settled = settle(update.toolCallId, tool);
    if (settled.length > 0) return settled;
    return tool.approvalRequested
      ? []
      : [announceInput(update.toolCallId, tool)];
  };

  return {
    start(
      messageId: string,
      metadata: ChatMessageMetadata,
    ): DarkwriteChatChunk[] {
      return [
        { type: "start", messageId, messageMetadata: metadata },
        { type: "start-step" },
      ];
    },

    handleUpdate(update: SessionUpdate): DarkwriteChatChunk[] {
      switch (update.sessionUpdate) {
        case "agent_message_chunk": {
          const { content } = update;
          if (content.type === "text") return appendText("text", content.text);
          if (content.type === "image")
            return [
              ...closeOpen(),
              {
                type: "file",
                url: `data:${content.mimeType};base64,${content.data}`,
                mediaType: content.mimeType,
              },
            ];
          return [];
        }
        case "agent_thought_chunk":
          return update.content.type === "text"
            ? appendText("reasoning", update.content.text)
            : [];
        case "tool_call":
          return tools.has(update.toolCallId)
            ? updateTool(update)
            : startTool(update);
        case "tool_call_update":
          return updateTool(update);
        case "plan":
          return [
            {
              type: "data-plan",
              id: "plan",
              data: { entries: planEntriesOf(update.entries) },
            },
          ];
        case "plan_update": {
          const { plan } = update;
          return [
            {
              type: "data-plan",
              id: `plan-${plan.planId}`,
              data:
                plan.type === "items"
                  ? { entries: planEntriesOf(plan.entries) }
                  : { entries: [], markdown: plan.content },
            },
          ];
        }
        case "plan_removed":
          return [
            {
              type: "data-plan",
              id: `plan-${update.planId}`,
              data: { entries: [] },
            },
          ];
        case "notice":
          return [
            ...closeOpen(),
            {
              type: "data-notice",
              id: generateId(),
              data: {
                severity: noticeSeverityOf(update.severity),
                title: update.title,
                description: update.description ?? undefined,
              },
            },
          ];
        default:
          return [];
      }
    },

    /** A data part that belongs where the conversation is now, such as a
     * question the agent asks. */
    data(chunk: DarkwriteChatChunk): DarkwriteChatChunk[] {
      return [...closeOpen(), chunk];
    },

    permissionRequest(
      approvalId: string,
      toolCall: ToolCallUpdate,
      options: PermissionOption[],
    ): DarkwriteChatChunk[] {
      const chunks: DarkwriteChatChunk[] = tools.has(toolCall.toolCallId)
        ? [...closeOpen(), ...updateTool(toolCall)]
        : startTool(toolCall);
      const tool = tools.get(toolCall.toolCallId);
      if (tool) tool.approvalRequested = true;
      const descriptor: ChatPermissionDescriptor = {
        options: options.map(({ optionId, name, kind }) => ({
          optionId,
          name,
          kind,
        })),
      };
      chunks.push({
        type: "tool-approval-request",
        approvalId,
        toolCallId: toolCall.toolCallId,
        reason: tool?.title,
        approvalDescriptor: descriptor,
      });
      return chunks;
    },

    permissionResponse(
      approvalId: string,
      toolCallId: string,
      approved: boolean,
    ): DarkwriteChatChunk[] {
      const chunks: DarkwriteChatChunk[] = [
        {
          type: "tool-approval-response",
          approvalId,
          approved,
          providerExecuted: true,
        },
      ];
      const tool = tools.get(toolCallId);
      if (!approved && tool && !tool.settled) {
        tool.settled = true;
        chunks.push({ type: "tool-output-denied", toolCallId });
      }
      return chunks;
    },

    finish(
      stopReason: StopReason,
      metadata: ChatMessageMetadata,
    ): DarkwriteChatChunk[] {
      const chunks: DarkwriteChatChunk[] = [
        ...closeOpen(),
        { type: "finish-step" },
      ];
      // A turn that changed files is a point the person may want to go
      // back to.
      if (fileChanges.length > 0)
        chunks.push({
          type: "data-checkpoint",
          id: "checkpoint",
          data: { files: fileChanges.length },
        });
      if (stopReason === "cancelled")
        return [
          ...chunks,
          { type: "message-metadata", messageMetadata: metadata },
          { type: "abort", reason: "cancelled" },
        ];
      return [
        ...chunks,
        {
          type: "finish",
          finishReason: finishReasonOf(stopReason),
          messageMetadata: metadata,
        },
      ];
    },

    error(errorText: string): DarkwriteChatChunk[] {
      return [...closeOpen(), { type: "error", errorText }];
    },
  };
}

export type IAcpChunkMapper = ReturnType<typeof AcpChunkMapper>;
