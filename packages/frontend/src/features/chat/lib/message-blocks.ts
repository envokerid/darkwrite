import type {
  ChatCheckpointData,
  ChatDataParts,
  ChatFileChangesData,
  ChatNoticeData,
  ChatQuestionData,
  ChatTestResultsData,
  ChatToolMetadata,
  DarkwriteChatMessage,
} from "@darkwrite/common";
import type {
  DynamicToolUIPart,
  FileUIPart,
  ReasoningUIPart,
  SourceUrlUIPart,
  TextUIPart,
} from "ai";

type Part = DarkwriteChatMessage["parts"][number];

/** One row of agent activity inside a trace. */
export type ChatStep =
  | { kind: "reasoning"; key: string; part: ReasoningUIPart }
  | {
      kind: "tool";
      key: string;
      part: DynamicToolUIPart;
      metadata: ChatToolMetadata;
      tests: ChatTestResultsData | undefined;
      /** Tool calls a subagent made, for subagent tools. */
      children: ChatStepTool[];
    }
  | { kind: "explore"; key: string; tools: ChatStepTool[] }
  | { kind: "question"; key: string; data: ChatQuestionData };

export type ChatStepTool = Extract<ChatStep, { kind: "tool" }>;

/** A piece of an assistant message, in the order the agent produced it. */
export type ChatBlock =
  | { kind: "text"; key: string; part: TextUIPart }
  | { kind: "steps"; key: string; steps: ChatStep[] }
  | { kind: "approval"; key: string; step: ChatStepTool }
  | { kind: "question"; key: string; id: string; data: ChatQuestionData }
  | { kind: "plan"; key: string; data: ChatDataParts["plan"] }
  | { kind: "notice"; key: string; data: ChatNoticeData }
  | { kind: "image"; key: string; part: FileUIPart };

export interface ChatMessageLayout {
  blocks: ChatBlock[];
  sources: SourceUrlUIPart[];
  files: ChatFileChangesData | undefined;
  checkpoint: ChatCheckpointData | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Reads the facts the main process attached to a tool part. */
export function toolMetadataOf(part: DynamicToolUIPart): ChatToolMetadata {
  const raw = isRecord(part.toolMetadata) ? part.toolMetadata : {};
  const kindOfInput =
    isRecord(part.input) && typeof part.input.kind === "string"
      ? part.input.kind
      : null;
  return {
    kind: typeof raw.kind === "string" ? raw.kind : kindOfInput,
    subagent: raw.subagent === true || undefined,
    parentToolCallId:
      typeof raw.parentToolCallId === "string"
        ? raw.parentToolCallId
        : undefined,
    command: typeof raw.command === "string" ? raw.command : undefined,
    exitCode: typeof raw.exitCode === "number" ? raw.exitCode : undefined,
  };
}

const EXPLORE_KINDS = new Set(["read", "search"]);

const isExplore = (step: ChatStep): step is ChatStepTool =>
  step.kind === "tool" &&
  EXPLORE_KINDS.has(step.metadata.kind ?? "") &&
  !step.metadata.subagent &&
  step.children.length === 0;

/** Folds runs of two or more read and search calls into one task. */
function groupExplores(steps: ChatStep[]): ChatStep[] {
  const grouped: ChatStep[] = [];
  let run: ChatStepTool[] = [];
  const flush = () => {
    if (run.length >= 2)
      grouped.push({
        kind: "explore",
        key: `explore-${run[0].key}`,
        tools: run,
      });
    else grouped.push(...run);
    run = [];
  };
  for (const step of steps) {
    if (isExplore(step)) {
      run.push(step);
      continue;
    }
    flush();
    grouped.push(step);
  }
  flush();
  return grouped;
}

/** Lays out an assistant message the way the AI Elements patterns show it:
 * consecutive activity shares one trace, prompts that wait for the person
 * stand on their own, and sources and changed files close the message. */
export function layoutOf(message: DarkwriteChatMessage): ChatMessageLayout {
  const tests = new Map<string, ChatTestResultsData>();
  const children = new Map<string, ChatStepTool[]>();
  const subagentIds = new Set<string>();
  const sources: SourceUrlUIPart[] = [];
  let files: ChatFileChangesData | undefined;
  let checkpoint: ChatCheckpointData | undefined;

  const toolStep = (part: DynamicToolUIPart): ChatStepTool => {
    const metadata = toolMetadataOf(part);
    return {
      kind: "tool",
      key: part.toolCallId,
      part,
      metadata,
      tests: undefined,
      children: [],
    };
  };

  // First pass: what belongs to something else.
  for (const part of message.parts) {
    if (part.type === "data-testResults" && part.id)
      tests.set(part.id.replace(/^tests-/, ""), part.data);
    else if (part.type === "dynamic-tool") {
      const metadata = toolMetadataOf(part);
      if (metadata.subagent) subagentIds.add(part.toolCallId);
    } else if (part.type === "source-url") {
      if (!sources.some((s) => s.url === part.url)) sources.push(part);
    } else if (part.type === "data-fileChanges") files = part.data;
    else if (part.type === "data-checkpoint") checkpoint = part.data;
  }
  for (const part of message.parts) {
    if (part.type !== "dynamic-tool") continue;
    const parent = toolMetadataOf(part).parentToolCallId;
    if (!parent || !subagentIds.has(parent)) continue;
    const step = toolStep(part);
    step.tests = tests.get(part.toolCallId);
    children.set(parent, [...(children.get(parent) ?? []), step]);
  }

  const blocks: ChatBlock[] = [];
  let steps: ChatStep[] = [];
  const flush = () => {
    if (steps.length > 0)
      blocks.push({
        kind: "steps",
        key: `steps-${steps[0].key}`,
        steps: groupExplores(steps),
      });
    steps = [];
  };
  const push = (block: ChatBlock) => {
    flush();
    blocks.push(block);
  };

  message.parts.forEach((part: Part, index) => {
    const key = `${index}`;
    switch (part.type) {
      case "text":
        if (part.text.trim()) push({ kind: "text", key, part });
        return;
      case "reasoning":
        steps.push({ kind: "reasoning", key, part });
        return;
      case "dynamic-tool": {
        const step = toolStep(part);
        const parent = step.metadata.parentToolCallId;
        if (parent && subagentIds.has(parent)) return;
        step.tests = tests.get(part.toolCallId);
        step.children = children.get(part.toolCallId) ?? [];
        if (part.state === "approval-requested")
          push({ kind: "approval", key, step });
        else steps.push(step);
        return;
      }
      case "data-question":
        if (part.data.status === "pending")
          push({ kind: "question", key, id: part.id ?? key, data: part.data });
        else steps.push({ kind: "question", key, data: part.data });
        return;
      case "data-plan":
        if (part.data.entries.length > 0 || part.data.markdown)
          push({ kind: "plan", key, data: part.data });
        return;
      case "data-notice":
        push({ kind: "notice", key, data: part.data });
        return;
      case "file":
        if (part.mediaType.startsWith("image/") && part.url.startsWith("data:"))
          push({ kind: "image", key, part });
        return;
      default:
        return;
    }
  });
  flush();
  return { blocks, sources, files, checkpoint };
}

/** The text of a message, as it is copied. */
export const messageText = (message: DarkwriteChatMessage) =>
  message.parts
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("\n\n");
