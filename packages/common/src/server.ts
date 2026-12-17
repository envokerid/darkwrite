import type {
  ChatAgentCatalog,
  ChatSessionState,
  ChatStreamEvent,
} from "./chat";
import type { FileLinkMetadata } from "./link";
import type { Note } from "./note";

/** HTTP routes of the Darkwrite server. Every route except `HEALTH` needs
 * the access token, as `Authorization: Bearer <token>` or, where a browser
 * cannot set headers (images, downloads), as the `token` query parameter. */
export const ServerHttpPath = {
  /** `GET` → {@link ServerHealth}. Open, so a client can tell a Darkwrite
   * server from a wrong URL before asking for the token. */
  HEALTH: "/api/health",
  /** `GET` → 204 when the token is right, 401 when it is not. */
  AUTH_CHECK: "/api/auth",
  /** `POST` a {@link ServerRpcRequest} → a `SerializedResult`. */
  RPC: "/api/rpc",
  /** `POST` the raw file bytes, with `?workspaceId=&fileType=` →
   * a `SerializedResult<EmbedResponseDTO>`. */
  EMBED_UPLOAD: "/api/embeds",
  /** `GET /api/embeds/<id>` → the file. Add `download=1` to get it as an
   * attachment. */
  EMBED_FILE: "/api/embeds/",
  /** `GET` → a zip of the server's data folder. */
  BACKUP: "/api/backup",
  /** `GET` with `?token=&clientId=` → a stream of {@link ServerEvent}s as
   * server-sent events. */
  EVENTS: "/api/events",
  /** WebSocket for live editing of notes (Hocuspocus). */
  COLLAB: "/api/collab",
  /** `POST` a backup zip as the body → 202, then the server restarts and
   * replaces its data with the backup. */
  RESTORE: "/api/restore",
  /** MCP server (Streamable HTTP) with tools to read and edit notes, for
   * chat agents and outside agents. */
  MCP: "/api/mcp",
  /** `GET /api/video-streams/<embed id>/<file>` → a file of a video's
   * streaming copy; see `VIDEO_STREAM_FILES`. Playlists come back with the
   * token added to every address in them. */
  VIDEO_STREAM: "/api/video-streams/",
} as const;

/** Header naming the app session that sent a call, so the server can
 * address events that belong to it alone, such as a chat turn's stream. */
export const CLIENT_ID_HEADER = "X-Darkwrite-Client";

/** What the server pushes to every connected app when something changes.
 * Apps apply each event as is; applying one twice is harmless. */
export type ServerEvent =
  | { type: "notes.upserted"; notes: Note[] }
  | { type: "notes.removed"; ids: string[] }
  | { type: "workspaces.changed" }
  /** Chat groups or threads changed; reload the list. */
  | { type: "chats.changed" }
  /** File links were created; sent to every app, the creator included. */
  | { type: "fileLinks.upserted"; links: FileLinkMetadata[] }
  /** A thread's saved messages changed. */
  | { type: "chat.messages"; threadId: string }
  /** A chunk of a chat turn, sent only to the app that started it. */
  | { type: "chat.stream"; event: ChatStreamEvent }
  | { type: "chat.session"; state: ChatSessionState }
  | { type: "chat.catalog"; catalog: ChatAgentCatalog };

/** What `GET /api/health` answers. */
export interface ServerHealth {
  ok: true;
  name: "darkwrite";
  version: string;
  /** Names the server's current copy of the data. It changes when a backup
   * is restored; an app holding an older one must reload. */
  epoch: string;
}

/** The first event on every event stream. */
export interface ServerStreamReady {
  clientId: string;
  epoch: string;
}

/** The body of a `POST /api/rpc` call. */
export interface ServerRpcRequest {
  /** Dotted path into `DarkwriteServerAPI`, such as `note.create`. */
  method: string;
  args: unknown[];
}

/** How a frontend reaches its server, and who it is there. Each frontend
 * keeps its own copy. */
export interface ServerConnection {
  /** Origin of the server, such as `http://192.168.1.10:8787`. */
  url: string;
  token: string;
  /** Shown to other people editing the same note. */
  displayName: string;
  /** Caret and avatar colour, as `#rrggbb`. */
  color: string;
}

/** Strips trailing slashes so paths can be appended to a server URL. */
export const normalizeServerUrl = (url: string) =>
  url.trim().replace(/\/+$/, "");
