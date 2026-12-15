import { join } from "node:path";

/** Where the server keeps its data. The names match the desktop app's
 * `darkwrite-data` folder, so an existing one can be copied in as is. */
export function DataPaths(dataDir: string) {
  return {
    DATA_DIR: dataDir,
    DB_PATH: join(dataDir, "darkwrite.db"),
    NOTE_CONTENTS_DIR: join(dataDir, "notes"),
    EMBED_DIR: join(dataDir, "embeds"),
    /** Live editing state, one Yjs file per note. Only the server writes
     * here; `notes/` keeps a JSON copy of every note. */
    YDOC_DIR: join(dataDir, "ydocs"),
    /** One folder per chat, where its agent works. */
    CHAT_WORKSPACES_DIR: join(dataDir, "chat-workspaces"),
    /** The agents chats can use, and how to start them. */
    CHAT_AGENTS_PATH: join(dataDir, "chat-agents.json"),
  };
}

export type DataPaths = ReturnType<typeof DataPaths>;
