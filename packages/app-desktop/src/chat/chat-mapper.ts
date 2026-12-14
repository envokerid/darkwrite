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
const toOptionalDate = (iso: string | null) => (iso ? toDate(iso) : null);
const toOptionalIso = (date: Date | null) => date?.toISOString() ?? null;

/** Converts the dates of a patch, leaving fields it does not set unset. */
function datesOfPatch(patch: {
  modifiedAt?: string;
  archivedAt?: string | null;
}): { modifiedAt?: Date; archivedAt?: Date | null } {
  return {
    ...(patch.modifiedAt && { modifiedAt: toDate(patch.modifiedAt) }),
    ...(patch.archivedAt !== undefined && {
      archivedAt: toOptionalDate(patch.archivedAt),
    }),
  };
}

export function chatGroupToRow(group: ChatGroup): NewChatGroupRow {
  return {
    ...group,
    archivedAt: toOptionalDate(group.archivedAt),
    createdAt: toDate(group.createdAt),
    modifiedAt: toDate(group.modifiedAt),
  };
}

export function chatGroupPatchToRow(patch: ChatGroupPatch): PatchChatGroupRow {
  const { modifiedAt, archivedAt, ...rest } = patch;
  return { ...rest, ...datesOfPatch({ modifiedAt, archivedAt }) };
}

export function chatGroupToDto(row: ChatGroupRow): ChatGroup {
  return {
    ...row,
    archivedAt: toOptionalIso(row.archivedAt),
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.modifiedAt.toISOString(),
  };
}

export function chatThreadToRow(thread: ChatThread): NewChatThreadRow {
  return {
    ...thread,
    archivedAt: toOptionalDate(thread.archivedAt),
    createdAt: toDate(thread.createdAt),
    modifiedAt: toDate(thread.modifiedAt),
  };
}

export function chatThreadPatchToRow(
  patch: ChatThreadPatch,
): PatchChatThreadRow {
  const { modifiedAt, archivedAt, ...rest } = patch;
  return { ...rest, ...datesOfPatch({ modifiedAt, archivedAt }) };
}

export function chatThreadToDto(row: ChatThreadRow): ChatThread {
  return {
    ...row,
    archivedAt: toOptionalIso(row.archivedAt),
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.modifiedAt.toISOString(),
  };
}
