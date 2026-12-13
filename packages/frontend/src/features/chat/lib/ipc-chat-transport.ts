import {
  type ChatAgentConfig,
  type ChatHistoryEntry,
  type ChatStreamEvent,
  type DarkwriteChatChunk,
  type DarkwriteChatMessage,
  DwError,
  generateId,
} from "@darkwrite/common";
import type { ChatTransport } from "ai";
import { DarkwriteAPIClient } from "@/api/api-client";

type OpenStream = {
  threadId: string;
  controller: ReadableStreamDefaultController<DarkwriteChatChunk>;
};

/** Streams that are still receiving chunks, keyed by stream id. */
const openStreams = new Map<string, OpenStream>();

const closeStream = (streamId: string) => {
  const stream = openStreams.get(streamId);
  if (!stream) return;
  openStreams.delete(streamId);
  stream.controller.close();
};

/** Feeds chunks from the main process into the matching open stream. */
export function handleChatStreamEvent(event: ChatStreamEvent) {
  if (event.type === "end") {
    closeStream(event.streamId);
    return;
  }
  openStreams.get(event.streamId)?.controller.enqueue(event.chunk);
}

/** Routes chunks the main process sends for chat turns into their streams. */
export function setupChatStreamEvents() {
  if (window.events) window.events.onChatStreamEvent(handleChatStreamEvent);
}

/** The stream that is currently answering in a thread, if any. Used to
 * answer permission requests while the turn runs. */
export function getOpenStreamId(threadId: string) {
  for (const [streamId, stream] of openStreams)
    if (stream.threadId === threadId) return streamId;
  return undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** What a turn sends besides the messages. Pass it as the `body` of
 * `sendMessage` and `regenerate`. */
export interface ChatTurnBody {
  /** The settings the agent should answer with, such as the model. */
  config: ChatAgentConfig;
}

export const turnBody = (config: ChatAgentConfig | null): ChatTurnBody => ({
  config: config ?? {},
});

function configOf(body: object | undefined): ChatAgentConfig {
  if (!isRecord(body) || !isRecord(body.config)) return {};
  const config: ChatAgentConfig = {};
  for (const [key, value] of Object.entries(body.config))
    if (typeof value === "string" || typeof value === "boolean")
      config[key] = value;
  return config;
}

/** The text of a message, as the agent reads it in a transcript. */
const historyEntryOf = (message: DarkwriteChatMessage): ChatHistoryEntry[] =>
  message.role === "system"
    ? []
    : [
        {
          id: message.id,
          role: message.role,
          text: message.parts
            .flatMap((p) => (p.type === "text" ? [p.text] : []))
            .join("\n\n"),
        },
      ];

/** Sends each turn to an ACP agent in the main process over IPC. The agent
 * keeps the conversation in its own session, so the newest user message is
 * sent with the ids and text of the earlier ones. The main process replays
 * them only when the session saw a different conversation. `chatId` is the
 * thread id. */
export const ipcChatTransport: ChatTransport<DarkwriteChatMessage> = {
  async sendMessages({ chatId, messages, abortSignal, body }) {
    const message = messages.at(-1);
    if (message?.role !== "user")
      return Promise.reject(new Error("There is no message to answer."));

    const streamId = generateId();
    const stream = new ReadableStream<DarkwriteChatChunk>({
      start(controller) {
        openStreams.set(streamId, { threadId: chatId, controller });
      },
      cancel() {
        openStreams.delete(streamId);
        DarkwriteAPIClient.chat.stream.cancel(streamId);
      },
    });

    abortSignal?.addEventListener("abort", () => {
      DarkwriteAPIClient.chat.stream.cancel(streamId);
      closeStream(streamId);
    });

    const started = await DarkwriteAPIClient.chat.stream.start({
      streamId,
      threadId: chatId,
      message,
      history: messages.slice(0, -1).flatMap(historyEntryOf),
      config: configOf(body),
    });
    if (started.isErr()) {
      openStreams.delete(streamId);
      return Promise.reject(new Error(DwError.stringify(started.error)));
    }
    return stream;
  },

  // Turns live in the main process and are not replayed after a reload.
  reconnectToStream: async () => null,
};
