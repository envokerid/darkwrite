import { randomUUID } from "node:crypto";
import type {
  ChatAgentConfig,
  DarkwriteChatMessage,
  NotePropertyMap,
} from "@darkwrite/common";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { PatchPartial } from "./sql";

const generatedUuid = () =>
  text()
    .primaryKey()
    .notNull()
    .$defaultFn(() => randomUUID());

const bool = () => integer({ mode: "boolean" });
const timestamp = (name?: string) =>
  name ? integer(name, { mode: "timestamp" }) : integer({ mode: "timestamp" });
const json = () => text({ mode: "json" });

export const workspace = sqliteTable("workspace", {
  id: generatedUuid(),
  name: text().notNull(),
  iconUrl: text(),
  createdAt: timestamp().notNull(),
  config: json(),
});

export const note = sqliteTable("note", {
  id: generatedUuid(),
  parentId: text(), // FIXME: on delete set null here please
  properties: json().$type<NotePropertyMap>().default({}).notNull(),
  propertyOrder: json().$type<string[]>().default([]).notNull(),
  title: text().notNull(),
  icon: text(),
  createdAt: timestamp().notNull(),
  modifiedAt: timestamp().notNull(),
  trashedAt: timestamp(),
  isFavorite: bool(),
  isTrashed: bool(),
  favoriteOrderHint: text().notNull(),
  orderHint: text().notNull(),
  workspaceId: text()
    .references(() => workspace.id, { onDelete: "cascade" })
    .notNull(),
});

export const embed = sqliteTable("embed", {
  id: text().primaryKey().notNull(),
  ownerId: text(),
  fileType: text().notNull(),
  fileSize: integer().notNull(),
  displayName: text(),
  fileName: text().notNull(),
  uploadedAt: timestamp().notNull(),
  workspaceId: text().references(() => workspace.id, { onDelete: "set null" }),
});

export const linkedFile = sqliteTable("linked_file", {
  id: generatedUuid(),
  filePath: text().notNull(),
});

export const chatGroup = sqliteTable("chat_group", {
  id: text().primaryKey().notNull(),
  title: text().notNull(),
  orderHint: text().notNull(),
  agentProfileId: text().notNull(),
  systemPrompt: text(),
  agentConfig: json().$type<ChatAgentConfig>(),
  archivedAt: timestamp(),
  createdAt: timestamp().notNull(),
  modifiedAt: timestamp().notNull(),
});

export const chatThread = sqliteTable("chat_thread", {
  id: text().primaryKey().notNull(),
  groupId: text()
    .references(() => chatGroup.id, { onDelete: "cascade" })
    .notNull(),
  title: text().notNull(),
  agentProfileId: text().notNull(),
  agentConfig: json().$type<ChatAgentConfig>(),
  /** The folder under chat-workspaces/ the thread's agent works in. It
   * stays the same when the thread moves to another group. */
  folderId: text().notNull(),
  archivedAt: timestamp(),
  createdAt: timestamp().notNull(),
  modifiedAt: timestamp().notNull(),
});

export const chatMessage = sqliteTable("chat_message", {
  id: text().primaryKey().notNull(),
  threadId: text()
    .references(() => chatThread.id, { onDelete: "cascade" })
    .notNull(),
  /** Position of the message in its thread. */
  seq: integer().notNull(),
  /** The serialized UIMessage. */
  message: json().$type<DarkwriteChatMessage>().notNull(),
});

export type WorkspaceRow = typeof workspace.$inferSelect;
export type NewWorkspaceRow = typeof workspace.$inferInsert;
export type PatchWorkspaceRow = PatchPartial<WorkspaceRow, "id">;

export type NoteRow = typeof note.$inferSelect;
export type NewNoteRow = typeof note.$inferInsert;
export type PatchNoteRow = PatchPartial<NoteRow, "id">;

export type EmbedRow = typeof embed.$inferSelect;
export type NewEmbedRow = typeof embed.$inferInsert;
export type PatchEmbedRow = PatchPartial<EmbedRow, "id">;

export type LinkedFileRow = typeof linkedFile.$inferSelect;
export type NewLinkedFileRow = typeof linkedFile.$inferInsert;

export type ChatGroupRow = typeof chatGroup.$inferSelect;
export type NewChatGroupRow = typeof chatGroup.$inferInsert;
export type PatchChatGroupRow = PatchPartial<ChatGroupRow, "id">;

export type ChatThreadRow = typeof chatThread.$inferSelect;
export type NewChatThreadRow = typeof chatThread.$inferInsert;
export type PatchChatThreadRow = PatchPartial<ChatThreadRow, "id">;

export type ChatMessageRow = typeof chatMessage.$inferSelect;
export type NewChatMessageRow = typeof chatMessage.$inferInsert;
