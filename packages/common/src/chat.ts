import type { UIMessage, UIMessageChunk } from "ai";
import z from "zod";
import { generateId } from "./id";

/** The built-in group that new chats go to. The sidebar lists its threads
 * under the Chats header instead of as a group, and it cannot be archived. */
export const GENERAL_CHAT_GROUP_ID = "general";

/** A chat group, shaped after AnythingLLM workspaces. Its instructions apply
 * to every thread in it. Groups are global and do not belong to a Darkwrite
 * workspace. */
export interface ChatGroup {
  id: string;
  title: string;
  orderHint: string;
  /** The agent new threads in the group start with. */
  agentProfileId: string;
  systemPrompt: string | null;
  /** The settings new threads in the group start with. */
  agentConfig: ChatAgentConfig | null;
  /** Set while the group is archived: hidden from the sidebar, kept on
   * disk, restorable. */
  archivedAt: string | null;
  createdAt: string;
  modifiedAt: string;
}

export type ChatConfigValue = string | boolean;

export type ChatAgentConfig = Record<string, ChatConfigValue>;

/** A conversation inside a chat group. Threads do not nest. */
export interface ChatThread {
  id: string;
  groupId: string;
  title: string;
  agentProfileId: string;
  /** Session config the agent should use, such as its model and effort,
   * keyed by ACP config option id. */
  agentConfig: ChatAgentConfig | null;
  /** The folder under the app's chat workspaces that the agent works in. It
   * stays the same when the thread moves to another group. */
  folderId: string;
  /** Set while the thread is archived: hidden from the sidebar, kept on
   * disk, restorable. */
  archivedAt: string | null;
  createdAt: string;
  modifiedAt: string;
}

export type ChatGroupPatch = Partial<Omit<ChatGroup, "id" | "createdAt">> &
  Pick<ChatGroup, "id">;
export type ChatThreadPatch = Partial<
  Omit<ChatThread, "id" | "folderId" | "createdAt">
> &
  Pick<ChatThread, "id">;

export interface ChatListResponseDTO {
  groups: ChatGroup[];
  threads: ChatThread[];
}

export interface ChatPlanEntry {
  content: string;
  priority: "high" | "medium" | "low";
  status: "pending" | "in_progress" | "completed";
}

export interface ChatTestCase {
  name: string;
  status: "passed" | "failed" | "skipped";
  durationMs?: number;
  error?: string;
}

export interface ChatTestSuite {
  name: string;
  tests: ChatTestCase[];
}

/** Test runner output the agent produced, parsed from a shell command. */
export interface ChatTestResultsData {
  runner: string;
  suites: ChatTestSuite[];
  passed: number;
  failed: number;
  skipped: number;
  durationMs?: number;
}

export interface ChatFileChange {
  path: string;
  kind: "added" | "modified" | "deleted" | "moved";
  additions: number;
  deletions: number;
}

/** The files the agent changed during a turn. */
export interface ChatFileChangesData {
  cwd: string;
  files: ChatFileChange[];
}

/** A turn the conversation can be restored to. */
export interface ChatCheckpointData {
  files: number;
}

/** Facts the main process derives from an ACP tool call, carried in the tool
 * part's `toolMetadata`. A type alias, so it stays assignable to JSON. */
export type ChatToolMetadata = {
  /** The ACP tool kind, such as "read", "execute" or "fetch". */
  kind: string | null;
  /** Set on a tool call that starts a subagent. */
  subagent?: boolean;
  /** The subagent tool call this call ran under. */
  parentToolCallId?: string;
  /** The shell command of an `execute` tool call. */
  command?: string;
  /** The exit code of an `execute` tool call, when the agent reported it. */
  exitCode?: number;
};

export interface ChatNoticeData {
  severity: "info" | "warning" | "error";
  title: string;
  description?: string;
}

export interface ChatQuestionOption {
  value: string;
  label: string;
  description?: string;
}

/** One field of a form the agent asks the person to fill in. */
export interface ChatQuestion {
  id: string;
  title: string;
  description?: string;
  kind: "single" | "multi" | "text" | "number" | "boolean";
  options: ChatQuestionOption[];
  /** The field that takes a typed answer instead of an option. */
  customId?: string;
  required: boolean;
}

export type ChatAnswerValue = string | number | boolean | string[];

/** A clarifying question from the agent, asked through ACP elicitation. */
export interface ChatQuestionData {
  message: string;
  questions: ChatQuestion[];
  status: "pending" | "answered" | "declined" | "cancelled";
  answers?: Record<string, ChatAnswerValue>;
}

export type ChatDataParts = {
  /** The agent's plan. Agents send either entries or a Markdown plan. */
  plan: { entries: ChatPlanEntry[]; markdown?: string };
  testResults: ChatTestResultsData;
  fileChanges: ChatFileChangesData;
  checkpoint: ChatCheckpointData;
  notice: ChatNoticeData;
  question: ChatQuestionData;
};

/** How full the agent's context window is, as reported by the agent. */
export interface ChatUsage {
  used: number;
  size: number;
  cost?: { amount: number; currency: string };
}

export interface ChatTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
}

export interface ChatMessageMetadata {
  createdAt?: string;
  agentProfileId?: string;
  finishedAt?: string;
  durationMs?: number;
  usage?: ChatUsage;
  tokens?: ChatTokenUsage;
  /** The model, effort and other config values the turn ran with. */
  config?: ChatAgentConfig;
}

/** Reasoning parts carry their duration in provider metadata. */
export interface ChatReasoningMetadata {
  darkwrite?: { durationMs?: number };
}

export type DarkwriteChatMessage = UIMessage<
  ChatMessageMetadata,
  ChatDataParts
>;

export type DarkwriteChatChunk = UIMessageChunk<
  ChatMessageMetadata,
  ChatDataParts
>;

/** The choices an agent offers when it asks for permission. Sent to the
 * renderer as the approval descriptor of a `tool-approval-request` chunk. */
export interface ChatPermissionOption {
  optionId: string;
  name: string;
  kind: "allow_once" | "allow_always" | "reject_once" | "reject_always";
}

export interface ChatPermissionDescriptor {
  options: ChatPermissionOption[];
}

export const ChatAgentProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  command: z.string().min(1),
  args: z.array(z.string()),
  env: z.record(z.string(), z.string()),
});

export const ChatAgentProfilesSchema = z.array(ChatAgentProfileSchema);

/** An ACP agent the chat feature can launch. The agent is started as a child
 * process and spoken to over stdio. */
export type ChatAgentProfile = z.infer<typeof ChatAgentProfileSchema>;

export interface ChatConfigSelectOption {
  value: string;
  name: string;
  description?: string;
  group?: string;
}

/** A setting the agent exposes for its session, such as the model. */
export type ChatConfigOption = {
  id: string;
  name: string;
  description?: string;
  /** "model", "thought_level" or "mode" for the well-known ones. */
  category: string | null;
} & (
  | { type: "select"; currentValue: string; options: ChatConfigSelectOption[] }
  | { type: "boolean"; currentValue: boolean }
);

export interface ChatAgentCommand {
  name: string;
  description: string;
  hint?: string;
}

/** What one agent offers, read from a throwaway session. */
export interface ChatAgentCatalogEntry {
  /** The agent's settings, with its own defaults as current values. */
  configOptions: ChatConfigOption[];
  commands: ChatAgentCommand[];
  /** Set when the agent could not be started or asked. */
  error?: string;
}

/** What each agent offers, keyed by agent profile id. Read when the app
 * starts and when the user refreshes it, so the composer never waits for an
 * agent. */
export type ChatAgentCatalog = Record<string, ChatAgentCatalogEntry>;

/** What the renderer knows about a thread's agent session. */
export interface ChatSessionState {
  threadId: string;
  agentName: string;
  configOptions: ChatConfigOption[];
  commands: ChatAgentCommand[];
  usage: ChatUsage | null;
  /** The title the agent gave the session, if any. */
  title: string | null;
  acceptsImages: boolean;
  acceptsFiles: boolean;
}

/** A message the agent has to know about, as plain text. Sent with every
 * turn so the main process can replay the thread into a fresh session. */
export interface ChatHistoryEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface ChatStreamStartRequest {
  streamId: string;
  threadId: string;
  /** The newest user message. ACP sessions keep their own history. */
  message: DarkwriteChatMessage;
  /** Every message before `message`, oldest first. */
  history: ChatHistoryEntry[];
  /** Config values the turn should run with. */
  config: ChatAgentConfig;
}

export type ChatStreamEvent =
  | { streamId: string; type: "chunk"; chunk: DarkwriteChatChunk }
  | { streamId: string; type: "end" };

export const ChatGroup = {
  new: (
    params: Pick<ChatGroup, "title" | "orderHint" | "agentProfileId">,
  ): ChatGroup => {
    const now = new Date().toISOString();
    return {
      id: generateId(),
      systemPrompt: null,
      agentConfig: null,
      archivedAt: null,
      createdAt: now,
      modifiedAt: now,
      ...params,
    };
  },
};

export const ChatThread = {
  /** A new thread, working in a folder of its own. */
  new: (
    params: Pick<
      ChatThread,
      "groupId" | "title" | "agentProfileId" | "agentConfig"
    >,
  ): ChatThread => {
    const now = new Date().toISOString();
    const id = generateId();
    return {
      id,
      folderId: id,
      archivedAt: null,
      createdAt: now,
      modifiedAt: now,
      ...params,
    };
  },
};

export const DEFAULT_CHAT_AGENT_PROFILES: ChatAgentProfile[] = [
  {
    id: "opencode",
    name: "OpenCode",
    command: "opencode",
    args: ["acp"],
    // OpenCode allows edits by default. Make every file edit, shell command
    // and web fetch ask first, so the request shows up in the chat.
    env: {
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        permission: { edit: "ask", bash: "ask", webfetch: "ask" },
      }),
    },
  },
  {
    id: "claude",
    name: "Claude",
    command: "npx",
    args: ["-y", "@agentclientprotocol/claude-agent-acp"],
    env: {},
  },
];
