import { Chat } from "@ai-sdk/react";
import type { DarkwriteChatMessage, DwResultAsync } from "@darkwrite/common";
import { safeValidateUIMessages } from "ai";
import { okAsync, ResultAsync } from "neverthrow";
import { DarkwriteAPIClient } from "@/api/api-client";
import notify from "@/features/notifications/notify";
import { ipcChatTransport } from "./ipc-chat-transport";

/** One `Chat` per thread, kept for the lifetime of the window. A turn keeps
 * streaming into its `Chat` when the user switches to another thread. */
const chats = new Map<string, Chat<DarkwriteChatMessage>>();

function createThreadChat(threadId: string, messages: DarkwriteChatMessage[]) {
  const chat = new Chat<DarkwriteChatMessage>({
    id: threadId,
    messages,
    transport: ipcChatTransport,
    onFinish: ({ messages: finished }) => {
      DarkwriteAPIClient.chat
        .saveMessages(threadId, finished)
        .orTee((error) =>
          notify.error(`Could not save the chat. ${error.message}`),
        );
    },
  });
  chats.set(threadId, chat);
  return chat;
}

/** Checks stored messages against the AI SDK message schema. Messages are
 * kept when the check fails, so a schema change never hides a thread; the
 * failure is logged instead. */
const validated = (messages: DarkwriteChatMessage[]) =>
  ResultAsync.fromSafePromise(
    safeValidateUIMessages<DarkwriteChatMessage>({ messages }),
  ).map((result) => {
    if (result.success) return result.data;
    console.warn("Stored chat messages do not match the schema", result.error);
    return messages;
  });

export function getThreadChat(
  threadId: string,
): DwResultAsync<Chat<DarkwriteChatMessage>> {
  const existing = chats.get(threadId);
  if (existing) return okAsync(existing);
  return DarkwriteAPIClient.chat
    .getMessages(threadId)
    .andThen(validated)
    .map(
      (messages) => chats.get(threadId) ?? createThreadChat(threadId, messages),
    );
}

export function disposeThreadChat(threadId: string) {
  const chat = chats.get(threadId);
  if (!chat) return;
  chats.delete(threadId);
  chat.stop();
}

/** Shows messages another app saved to a thread. A thread that is answering
 * right now keeps its own copy until the turn ends. */
export function refreshThreadChat(threadId: string) {
  const chat = chats.get(threadId);
  if (!chat || chat.status !== "ready") return okAsync();
  return DarkwriteAPIClient.chat
    .getMessages(threadId)
    .andThen(validated)
    .map((messages) => {
      if (chat.status === "ready") chat.messages = messages;
    });
}
