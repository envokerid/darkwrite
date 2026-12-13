/** Readers for the ACP tool call data the main process puts in a tool
 * part's `input` ({ kind, rawInput, content, locations }) and `output`
 * ({ content, rawOutput }). Parts come from storage too, so every field is
 * checked. */

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "diff"; path: string; oldText: string | null; newText: string }
  | { type: "image"; mimeType: string; data: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function toolContentOf(value: unknown): ToolContent[] {
  if (!isRecord(value) || !Array.isArray(value.content)) return [];
  return value.content.flatMap((item): ToolContent[] => {
    if (!isRecord(item)) return [];
    if (
      item.type === "diff" &&
      typeof item.path === "string" &&
      typeof item.newText === "string"
    )
      return [
        {
          type: "diff",
          path: item.path,
          oldText: typeof item.oldText === "string" ? item.oldText : null,
          newText: item.newText,
        },
      ];
    if (item.type !== "content" || !isRecord(item.content)) return [];
    const block = item.content;
    if (block.type === "text" && typeof block.text === "string")
      return [{ type: "text", text: block.text }];
    if (
      block.type === "image" &&
      typeof block.data === "string" &&
      typeof block.mimeType === "string"
    )
      return [{ type: "image", mimeType: block.mimeType, data: block.data }];
    return [];
  });
}

export const toolTextOf = (value: unknown) =>
  toolContentOf(value)
    .flatMap((c) => (c.type === "text" ? [c.text] : []))
    .join("\n");

export function toolLocationsOf(input: unknown): string[] {
  if (!isRecord(input) || !Array.isArray(input.locations)) return [];
  return input.locations.flatMap((l) =>
    isRecord(l) && typeof l.path === "string" ? [l.path] : [],
  );
}

/** A string field of the agent's raw tool input, such as `prompt`. */
export function rawInputField(input: unknown, field: string) {
  if (!isRecord(input) || !isRecord(input.rawInput)) return undefined;
  const value = input.rawInput[field];
  return typeof value === "string" && value ? value : undefined;
}

/** The last path segment, for compact titles. */
export const baseName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

const STACK_FRAME = /^\s*at .+(\(.+:\d+:\d+\)|:\d+:\d+)$/m;
const PY_FRAME = /^\s*File ".+", line \d+/m;

/** Whether an error text carries a stack trace worth laying out. */
export const looksLikeStackTrace = (text: string) =>
  STACK_FRAME.test(text) || PY_FRAME.test(text);
