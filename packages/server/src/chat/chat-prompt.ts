import { pathToFileURL } from "node:url";
import type {
  AvailableCommand,
  ContentBlock,
  SessionConfigOption,
} from "@agentclientprotocol/sdk";
import type {
  ChatAgentCommand,
  ChatAgentConfig,
  ChatConfigOption,
  ChatHistoryEntry,
  DarkwriteChatMessage,
} from "@darkwrite/common";
import { parseDataUrl } from "./chat-attachments";

/** Renders earlier messages as plain text. A thread outlives the agent's
 * session (the app restarts, a message is edited or retried), so a fresh
 * session gets the conversation so far in its first prompt.
 * @param attachments where the files of earlier messages are saved, by
 * message id */
export function transcriptOf(
  history: ChatHistoryEntry[],
  attachments: Map<string, string[]> = new Map(),
) {
  const lines = history
    .map((m) => {
      const paths = attachments.get(m.id) ?? [];
      const text = [m.text.trim(), ...paths.map((p) => `[Attached: ${p}]`)]
        .filter(Boolean)
        .join("\n");
      if (!text) return null;
      return `${m.role === "user" ? "User" : "Assistant"}: ${text}`;
    })
    .filter((line) => line !== null);
  if (lines.length === 0) return null;
  return [
    "<conversation-so-far>",
    "This conversation started earlier. Continue from where it left off.",
    ...lines,
    "</conversation-so-far>",
  ].join("\n\n");
}

const TEXT_TYPES =
  /^(text\/|application\/(json|xml|yaml|x-yaml|javascript|typescript|toml|x-sh|sql))/;

export interface PromptCapabilities {
  images: boolean;
  /** Whether the agent takes embedded files (ACP `embeddedContext`). */
  files: boolean;
}

/** Turns the person's message into ACP prompt content. Images and files go
 * in as their own blocks when the agent takes them; text files are inlined
 * otherwise. A last block says where the files are saved, so the agent can
 * open, edit or pass on the files themselves.
 * @param paths where each file part is saved, from `saveAttachments` */
export function promptBlocksOf(
  message: DarkwriteChatMessage,
  can: PromptCapabilities,
  paths: (string | null)[],
): ContentBlock[] {
  const fileParts = message.parts.filter((part) => part.type === "file");
  const blocks = message.parts.flatMap((part): ContentBlock[] => {
    if (part.type === "text") return [{ type: "text", text: part.text }];
    if (part.type !== "file") return [];

    const parsed = parseDataUrl(part.url);
    const name = part.filename ?? "attachment";
    if (!parsed)
      return [{ type: "resource_link", uri: part.url, name, mimeType: null }];
    const { mimeType, data } = parsed;
    const path = paths[fileParts.indexOf(part)];
    const uri = path
      ? pathToFileURL(path).href
      : `file:///${encodeURIComponent(name)}`;

    if (mimeType.startsWith("image/") && can.images)
      return [{ type: "image", mimeType, data, uri }];
    if (TEXT_TYPES.test(mimeType)) {
      const text = Buffer.from(data, "base64").toString("utf8");
      return can.files
        ? [{ type: "resource", resource: { uri, mimeType, text } }]
        : [{ type: "text", text: `<file name="${name}">\n${text}\n</file>` }];
    }
    if (can.files)
      return [{ type: "resource", resource: { uri, mimeType, blob: data } }];
    return [];
  });

  const saved = paths.filter((path) => path !== null);
  if (saved.length === 0) return blocks;
  const note = [
    "<attached-files>",
    "The person attached these files. They are saved in your folder:",
    ...saved,
    "</attached-files>",
  ].join("\n");
  return [...blocks, { type: "text", text: note }];
}

/** The well-known config option categories ACP defines. */
const categoryOf = (option: SessionConfigOption) => option.category ?? null;

export function configOptionsOf(
  options: SessionConfigOption[],
): ChatConfigOption[] {
  return options.map((option): ChatConfigOption => {
    const base = {
      id: option.id,
      name: option.name,
      description: option.description ?? undefined,
      category: categoryOf(option),
    };
    if (option.type === "boolean")
      return { ...base, type: "boolean", currentValue: option.currentValue };
    return {
      ...base,
      type: "select",
      currentValue: option.currentValue,
      options: option.options.flatMap((entry) =>
        "group" in entry
          ? entry.options.map((o) => ({
              value: o.value,
              name: o.name,
              description: o.description ?? undefined,
              group: entry.name,
            }))
          : [
              {
                value: entry.value,
                name: entry.name,
                description: entry.description ?? undefined,
              },
            ],
      ),
    };
  });
}

export const commandsOf = (commands: AvailableCommand[]): ChatAgentCommand[] =>
  commands.map(({ name, description, input }) => ({
    name,
    description,
    hint: input?.hint,
  }));

/** The config values the session runs with now. */
export const configValuesOf = (options: ChatConfigOption[]): ChatAgentConfig =>
  Object.fromEntries(options.map((o) => [o.id, o.currentValue]));

/** The settings whose wanted value differs from the session's, for settings
 * the session still offers and values it still accepts. */
export function configChangesOf(
  options: ChatConfigOption[],
  wanted: ChatAgentConfig,
): [string, string | boolean][] {
  return options.flatMap((option): [string, string | boolean][] => {
    const value = wanted[option.id];
    if (value === undefined || value === option.currentValue) return [];
    if (option.type === "boolean")
      return typeof value === "boolean" ? [[option.id, value]] : [];
    return typeof value === "string" &&
      option.options.some((o) => o.value === value)
      ? [[option.id, value]]
      : [];
  });
}
