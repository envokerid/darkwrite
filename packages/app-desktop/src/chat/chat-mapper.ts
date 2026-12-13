import type {
  ChatGroup,
  ChatGroupPatch,
  ChatThread,
  ChatThreadPatch,
} from "@darkwrite/common";
import type {
  ChatGroupRow,
  ChatThreadRow,
  NewChatGroupRow,
  NewChatThreadRow,
  PatchChatGroupRow,
  PatchChatThreadRow,
} from "@/db/schema";

const toDate = (iso: string) => new Date(iso);

export function chatGroupToRow(group: ChatGroup): NewChatGroupRow {
  return {
    ...group,
    createdAt: toDate(group.createdAt),
    modifiedAt: toDate(group.modifiedAt),
  };
}

export function chatGroupPatchToRow(patch: ChatGroupPatch): PatchChatGroupRow {
  const { modifiedAt, ...rest } = patch;
  return modifiedAt ? { ...rest, modifiedAt: toDate(modifiedAt) } : rest;
}

export function chatGroupToDto(row: ChatGroupRow): ChatGroup {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.modifiedAt.toISOString(),
  };
}

export function chatThreadToRow(thread: ChatThread): NewChatThreadRow {
  return {
    ...thread,
    createdAt: toDate(thread.createdAt),
    modifiedAt: toDate(thread.modifiedAt),
  };
}

export function chatThreadPatchToRow(
  patch: ChatThreadPatch,
): PatchChatThreadRow {
  const { modifiedAt, ...rest } = patch;
  return modifiedAt ? { ...rest, modifiedAt: toDate(modifiedAt) } : rest;
}

export function chatThreadToDto(row: ChatThreadRow): ChatThread {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.modifiedAt.toISOString(),
  };
}
