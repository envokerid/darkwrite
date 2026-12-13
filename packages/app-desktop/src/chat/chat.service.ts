import type {
  ChatGroup,
  ChatGroupPatch,
  ChatListResponseDTO,
  ChatThread,
  ChatThreadPatch,
  DarkwriteChatMessage,
} from "@darkwrite/common";
import { ResultAsync } from "neverthrow";
import type { DatabaseType } from "@/db";
import { resolveTx, transactional } from "@/db/transactional";
import { ChatDAO } from "./chat.dao";
import {
  chatGroupPatchToRow,
  chatGroupToDto,
  chatGroupToRow,
  chatThreadPatchToRow,
  chatThreadToDto,
  chatThreadToRow,
} from "./chat-mapper";

export function ChatService(db: DatabaseType) {
  const dao = ChatDAO(() => resolveTx(db));

  const getAll = () =>
    ResultAsync.combine([dao.findAllGroups(), dao.findAllThreads()]).map(
      ([groups, threads]): ChatListResponseDTO => ({
        groups: groups.map(chatGroupToDto),
        threads: threads.map(chatThreadToDto),
      }),
    );

  const createGroup = (group: ChatGroup, firstThread: ChatThread) =>
    transactional(
      () =>
        dao
          .createGroup(chatGroupToRow(group))
          .andThen(() => dao.createThread(chatThreadToRow(firstThread))),
      db,
    );

  const updateGroup = (patch: ChatGroupPatch) =>
    dao.updateGroup(chatGroupPatchToRow(patch));

  const deleteGroup = (id: string) =>
    transactional(() => dao.deleteGroup(id), db);

  const createThread = (thread: ChatThread) =>
    dao.createThread(chatThreadToRow(thread));

  const updateThread = (patch: ChatThreadPatch) =>
    dao.updateThread(chatThreadPatchToRow(patch));

  const deleteThread = (id: string) =>
    transactional(() => dao.deleteThread(id), db);

  const getMessages = (threadId: string) =>
    dao
      .findMessages(threadId)
      .map((rows) => rows.map((row): DarkwriteChatMessage => row.message));

  const saveMessages = (threadId: string, messages: DarkwriteChatMessage[]) =>
    transactional(
      () =>
        dao.replaceMessages(
          threadId,
          messages.map((message, seq) => ({
            id: message.id,
            threadId,
            seq,
            message,
          })),
        ),
      db,
    );

  return {
    getAll,
    createGroup,
    updateGroup,
    deleteGroup,
    createThread,
    updateThread,
    deleteThread,
    getMessages,
    saveMessages,
  };
}

export type IChatService = ReturnType<typeof ChatService>;
