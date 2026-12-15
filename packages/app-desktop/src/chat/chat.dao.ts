import type { DwResultAsync } from "@darkwrite/common";
import { asc, eq, inArray } from "drizzle-orm";
import { dbResult } from "@/db/db-result";
import {
  type ChatGroupRow,
  type ChatMessageRow,
  type ChatThreadRow,
  chatGroup,
  chatMessage,
  chatThread,
  type NewChatGroupRow,
  type NewChatMessageRow,
  type NewChatThreadRow,
  type PatchChatGroupRow,
  type PatchChatThreadRow,
} from "@/db/schema";
import type { TxResolver } from "@/db/transactional";

// Foreign keys are not enforced on this connection, so deletes remove
// children explicitly instead of relying on ON DELETE CASCADE.

export function ChatDAO(tx: TxResolver) {
  const findAllGroups = (): DwResultAsync<ChatGroupRow[]> =>
    dbResult(() => tx().select().from(chatGroup));

  const findAllThreads = (): DwResultAsync<ChatThreadRow[]> =>
    dbResult(() => tx().select().from(chatThread));

  const createGroup = (row: NewChatGroupRow): DwResultAsync<void> =>
    dbResult(async () => {
      await tx().insert(chatGroup).values(row);
    });

  const updateGroup = (patch: PatchChatGroupRow): DwResultAsync<void> =>
    dbResult(async () => {
      await tx().update(chatGroup).set(patch).where(eq(chatGroup.id, patch.id));
    });

  /** Deletes the group with its threads and messages, and returns the ids
   * of the deleted threads. */
  const deleteGroup = (id: string): DwResultAsync<string[]> =>
    dbResult(async () => {
      const threads = await tx()
        .select({ id: chatThread.id })
        .from(chatThread)
        .where(eq(chatThread.groupId, id));
      const threadIds = threads.map((t) => t.id);
      if (threadIds.length > 0) {
        await tx()
          .delete(chatMessage)
          .where(inArray(chatMessage.threadId, threadIds));
      }
      await tx().delete(chatThread).where(eq(chatThread.groupId, id));
      await tx().delete(chatGroup).where(eq(chatGroup.id, id));
      return threadIds;
    });

  const createThread = (row: NewChatThreadRow): DwResultAsync<void> =>
    dbResult(async () => {
      await tx().insert(chatThread).values(row);
    });

  const updateThread = (patch: PatchChatThreadRow): DwResultAsync<void> =>
    dbResult(async () => {
      await tx()
        .update(chatThread)
        .set(patch)
        .where(eq(chatThread.id, patch.id));
    });

  const deleteThread = (id: string): DwResultAsync<void> =>
    dbResult(async () => {
      await tx().delete(chatMessage).where(eq(chatMessage.threadId, id));
      await tx().delete(chatThread).where(eq(chatThread.id, id));
    });

  const findMessages = (threadId: string): DwResultAsync<ChatMessageRow[]> =>
    dbResult(() =>
      tx()
        .select()
        .from(chatMessage)
        .where(eq(chatMessage.threadId, threadId))
        .orderBy(asc(chatMessage.seq)),
    );

  const replaceMessages = (
    threadId: string,
    rows: NewChatMessageRow[],
  ): DwResultAsync<void> =>
    dbResult(async () => {
      await tx().delete(chatMessage).where(eq(chatMessage.threadId, threadId));
      if (rows.length > 0) await tx().insert(chatMessage).values(rows);
    });

  return {
    findAllGroups,
    findAllThreads,
    createGroup,
    updateGroup,
    deleteGroup,
    createThread,
    updateThread,
    deleteThread,
    findMessages,
    replaceMessages,
  };
}
