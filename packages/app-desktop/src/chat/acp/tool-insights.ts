import type {
  ToolCallContent,
  ToolCallLocation,
  ToolCallStatus,
  ToolKind,
} from "@agentclientprotocol/sdk";
import type { ChatFileChange } from "@darkwrite/common";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const stringOf = (value: unknown) =>
  typeof value === "string" && value.length > 0 ? value : undefined;

/** The text blocks of a tool call's content, joined. */
export const contentText = (content: ToolCallContent[]) =>
  content
    .flatMap((c) =>
      c.type === "content" && c.content.type === "text" ? [c.content.text] : [],
    )
    .join("\n");

/** The command line of a shell tool call. */
export function commandOf(
  kind: ToolKind | null,
  rawInput: unknown,
  title: string,
): string | undefined {
  if (kind !== "execute") return undefined;
  if (isRecord(rawInput)) {
    const command = rawInput.command;
    if (typeof command === "string" && command) return command;
    if (Array.isArray(command) && command.every((c) => typeof c === "string"))
      return command.join(" ");
  }
  return title || undefined;
}

const FENCED = /^```[\w-]*\n([\s\S]*?)\n?```\s*$/;

/** A shell tool's output without the Markdown fence some agents wrap it in. */
export const terminalOutputOf = (text: string) => {
  const match = FENCED.exec(text.trim());
  return match ? match[1] : text;
};

const EXIT_LINE = /^Exit code (\d+)(?:\n|$)/;

/** The exit code of a shell tool call. Agents report it in different places:
 * OpenCode in `rawOutput.metadata.exit`, Claude as a leading "Exit code N"
 * line on failure. */
export function exitCodeOf(
  status: ToolCallStatus,
  rawOutput: unknown,
  output: string,
): number | undefined {
  if (isRecord(rawOutput)) {
    const metadata = isRecord(rawOutput.metadata) ? rawOutput.metadata : {};
    for (const value of [
      metadata.exit,
      rawOutput.exitCode,
      rawOutput.exit_code,
      rawOutput.returnCode,
    ])
      if (typeof value === "number") return value;
  }
  const line = EXIT_LINE.exec(output);
  if (line) return Number(line[1]);
  return status === "completed" ? 0 : undefined;
}

export interface ToolSource {
  url: string;
  title?: string;
}

const MAX_SOURCES = 20;
const TITLED_URL = /^(?:[-*]\s+)?(.+?) \((https?:\/\/[^\s)]+)\)\s*$/;
const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
const TITLE_LINE = /^Title:\s*(.+)$/i;
const URL_LINE = /^URL:\s*(https?:\/\/\S+)$/i;

const WEB_TOOL_NAME = /^web[_ -]?(search|fetch)$/i;

const isHttpUrl = (value: string) => /^https?:\/\//.test(value);

/** Whether a tool call reads the web. Fetches carry the `fetch` kind, but
 * web searches often don't: OpenCode files `websearch` under `other`, so the
 * tool name decides too. */
export function isWebTool(kind: ToolKind | null, names: string[]): boolean {
  return kind === "fetch" || names.some((name) => WEB_TOOL_NAME.test(name));
}

/** The web pages a fetch or search tool call read. */
export function sourcesOf({
  web,
  rawInput,
  output,
}: {
  web: boolean;
  rawInput: unknown;
  output: string;
}): ToolSource[] {
  if (!web) return [];
  const found = new Map<string, ToolSource>();
  const add = (url: string, title?: string) => {
    if (found.size >= MAX_SOURCES) return;
    const existing = found.get(url);
    if (!existing) found.set(url, { url, title });
    else if (!existing.title && title) existing.title = title;
  };

  const url = isRecord(rawInput) ? stringOf(rawInput.url) : undefined;
  if (url && isHttpUrl(url)) add(url);

  // Search results come back as "Title (url)" lines (Claude), Markdown
  // links, or "Title:"/"URL:" pairs (Exa based searches).
  let pendingTitle: string | undefined;
  for (const line of output.split("\n")) {
    const trimmed = line.trim();
    const titled = TITLED_URL.exec(trimmed);
    if (titled) {
      add(titled[2], titled[1]);
      continue;
    }
    const title = TITLE_LINE.exec(trimmed);
    if (title) {
      pendingTitle = title[1];
      continue;
    }
    const bare = URL_LINE.exec(trimmed);
    if (bare) {
      add(bare[1], pendingTitle);
      pendingTitle = undefined;
      continue;
    }
    for (const link of trimmed.matchAll(MARKDOWN_LINK)) add(link[2], link[1]);
  }
  return [...found.values()];
}

/** Counts added and removed lines between two versions of a file. Lines are
 * matched as a multiset, which is close enough for a summary. */
function lineChanges(oldText: string, newText: string) {
  const remaining = new Map<string, number>();
  const oldLines = oldText ? oldText.split("\n") : [];
  for (const line of oldLines)
    remaining.set(line, (remaining.get(line) ?? 0) + 1);
  let additions = 0;
  for (const line of newText ? newText.split("\n") : []) {
    const count = remaining.get(line) ?? 0;
    if (count > 0) remaining.set(line, count - 1);
    else additions += 1;
  }
  let deletions = 0;
  for (const count of remaining.values()) deletions += count;
  return { additions, deletions };
}

/** The files a completed edit, delete or move changed. */
export function fileChangesOf(
  kind: ToolKind | null,
  content: ToolCallContent[],
  locations: ToolCallLocation[],
): ChatFileChange[] {
  const diffs = content.flatMap((c) => (c.type === "diff" ? [c] : []));
  if (diffs.length > 0)
    return diffs.map((diff) => ({
      path: diff.path,
      kind: diff.oldText == null ? "added" : "modified",
      ...lineChanges(diff.oldText ?? "", diff.newText),
    }));
  if (kind === "delete")
    return locations.map(({ path }) => ({
      path,
      kind: "deleted",
      additions: 0,
      deletions: 0,
    }));
  if (kind === "move" && locations.length > 0) {
    const target = locations[locations.length - 1];
    return [{ path: target.path, kind: "moved", additions: 0, deletions: 0 }];
  }
  return [];
}

/** Merges a tool call's changes into what the turn changed so far. A file
 * keeps the kind it first had, so a file added and then edited stays added. */
export function mergeFileChanges(
  current: ChatFileChange[],
  next: ChatFileChange[],
): ChatFileChange[] {
  const merged = new Map(current.map((f) => [f.path, { ...f }]));
  for (const change of next) {
    const existing = merged.get(change.path);
    if (!existing) {
      merged.set(change.path, { ...change });
      continue;
    }
    existing.additions += change.additions;
    existing.deletions += change.deletions;
    if (change.kind === "deleted") existing.kind = "deleted";
  }
  return [...merged.values()];
}

const SUBAGENT_TOOLS = new Set(["subagent", "task", "agent"]);

/** Whether a tool call starts a subagent: Claude's Task/Agent tools and
 * OpenCode's subagent tool. */
export function isSubagentTool(toolName: string, rawInput: unknown) {
  if (!SUBAGENT_TOOLS.has(toolName.toLowerCase())) return false;
  return (
    isRecord(rawInput) &&
    (typeof rawInput.prompt === "string" ||
      typeof rawInput.subagent_type === "string" ||
      typeof rawInput.agent === "string")
  );
}

/** The subagent tool call a Claude tool call ran under. */
export function parentToolCallIdOf(meta: unknown): string | undefined {
  if (!isRecord(meta) || !isRecord(meta.claudeCode)) return undefined;
  return stringOf(meta.claudeCode.parentToolUseId);
}
