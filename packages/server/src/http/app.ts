import { timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import {
  CLIENT_ID_HEADER,
  type DarkwriteServerAPI,
  type ServerHealth,
  ServerHttpPath,
  type ServerStreamReady,
  serializeResultAsync,
} from "@darkwrite/common";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import type { IBackupService } from "@/backup/backup.service";
import type { IRestoreService } from "@/backup/restore.service";
import { contentTypeOf } from "@/embed/embed.handler";
import type { IEmbedService } from "@/embed/embed.service";
import { embedToDto } from "@/embed/embed-mapper";
import type { IEventHub } from "@/events/event-hub";
import log from "@/lib/log";
import { withRequestContext } from "@/lib/request-context";
import { handleNotesMcpRequest } from "@/notes-mcp/notes-mcp";
import type { INotesTools } from "@/notes-mcp/notes-tools";
import { RpcRouter } from "./rpc";

const MAX_RPC_BYTES = 50 * 1024 * 1024;
const MAX_EMBED_BYTES = 200 * 1024 * 1024;
const MAX_RESTORE_BYTES = 4 * 1024 * 1024 * 1024;
/** Keeps idle event streams open through proxies that drop silent ones. */
const EVENT_PING_MS = 25_000;

/** Compares tokens in constant time. */
function sameToken(expected: Buffer, given: string | undefined) {
  if (!given) return false;
  const buffer = Buffer.from(given);
  return buffer.length === expected.length && timingSafeEqual(buffer, expected);
}

/** Lets a request through when it carries the token, as a bearer header or,
 * for images and downloads, as the `token` query parameter. */
function requireToken(token: string): MiddlewareHandler {
  const expected = Buffer.from(token);
  return async (c, next) => {
    const header = c.req.header("Authorization");
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (sameToken(expected, bearer ?? c.req.query("token"))) return next();
    return c.json({ error: "Missing or wrong access token." }, 401);
  };
}

/** A file name that is safe inside a Content-Disposition header. */
const safeFileName = (name: string) =>
  name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";

export function createApp(deps: {
  token: string;
  version: string;
  api: DarkwriteServerAPI;
  embedService: IEmbedService;
  backupService: IBackupService;
  events: IEventHub;
  notesTools: INotesTools;
  restoreService: IRestoreService;
  /** Called once a backup is staged; the server must restart to apply it. */
  onRestoreStaged: () => void;
  epoch: string;
  webDir: string | null;
}) {
  const app = new Hono();
  const rpc = RpcRouter(deps.api);

  // Clients authenticate with a header, never cookies, so any origin may
  // call the API. The desktop app's pages come from file:// or a dev port.
  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowHeaders: ["Authorization", "Content-Type", CLIENT_ID_HEADER],
      allowMethods: ["GET", "POST", "OPTIONS"],
    }),
  );

  app.get(ServerHttpPath.HEALTH, (c) =>
    c.json({
      ok: true,
      name: "darkwrite",
      version: deps.version,
      epoch: deps.epoch,
    } satisfies ServerHealth),
  );

  app.use("/api/*", async (c, next) => {
    if (c.req.path === ServerHttpPath.HEALTH) return next();
    return requireToken(deps.token)(c, next);
  });

  app.get(ServerHttpPath.AUTH_CHECK, (c) => c.body(null, 204));

  app.post(
    ServerHttpPath.RPC,
    bodyLimit({ maxSize: MAX_RPC_BYTES }),
    async (c) => {
      const body = await c.req.json().catch(() => null);
      const clientId = c.req.header(CLIENT_ID_HEADER) ?? null;
      return c.json(await withRequestContext({ clientId }, () => rpc(body)));
    },
  );

  app.post(
    ServerHttpPath.EMBED_UPLOAD,
    bodyLimit({ maxSize: MAX_EMBED_BYTES }),
    async (c) => {
      const workspaceId = c.req.query("workspaceId") ?? "";
      const fileType = c.req.query("fileType") ?? "";
      const buffer = await c.req.arrayBuffer();
      const result = deps.embedService
        .createFromArrayBuffer(buffer, fileType, workspaceId)
        .map((row) => ({ embed: embedToDto(row) }));
      return c.json(await serializeResultAsync(result));
    },
  );

  app.get(`${ServerHttpPath.EMBED_FILE}:id`, async (c) => {
    const result = await deps.embedService.getEmbedFile(c.req.param("id"));
    if (result.isErr()) return c.json({ error: "Embed not found." }, 404);
    const { embed, buffer } = result.value;
    c.header("Content-Type", contentTypeOf(embed.fileType));
    c.header("Cache-Control", "private, max-age=31536000, immutable");
    if (c.req.query("download")) {
      const name = embed.displayName ?? embed.fileName;
      const ext = embed.fileType.includes("/") ? "" : `.${embed.fileType}`;
      const fileName = safeFileName(name.endsWith(ext) ? name : name + ext);
      c.header("Content-Disposition", `attachment; filename="${fileName}"`);
    }
    return c.body(new Uint8Array(buffer));
  });

  app.get(ServerHttpPath.BACKUP, async (c) => {
    const result = await deps.backupService.create();
    if (result.isErr()) {
      log.error("Backup failed:", result.error);
      return c.json({ error: result.error.message }, 500);
    }
    const archive = result.value;
    const { size } = await stat(archive.path);
    const stream = createReadStream(archive.path);
    stream.on("close", () => void archive.dispose());
    const date = new Date().toISOString().slice(0, 10);
    c.header("Content-Type", "application/zip");
    c.header("Content-Length", String(size));
    c.header(
      "Content-Disposition",
      `attachment; filename="darkwrite-backup-${date}.zip"`,
    );
    return c.body(Readable.toWeb(stream) as ReadableStream);
  });

  app.post(
    ServerHttpPath.RESTORE,
    bodyLimit({ maxSize: MAX_RESTORE_BYTES }),
    async (c) => {
      const body = c.req.raw.body;
      if (!body) return c.json({ error: "The backup is empty." }, 400);
      const staged = await deps.restoreService.stage(body);
      if (staged.isErr()) return c.json({ error: staged.error.message }, 400);
      log.info("A backup was uploaded. Restarting to restore it.");
      deps.onRestoreStaged();
      return c.body(null, 202);
    },
  );

  app.all(ServerHttpPath.MCP, (c) =>
    handleNotesMcpRequest(c.req.raw, deps.notesTools, deps.version),
  );

  app.get(ServerHttpPath.EVENTS, (c) => {
    const clientId = c.req.query("clientId") || crypto.randomUUID();
    // tells nginx not to hold events back in its buffer
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const unsubscribe = deps.events.subscribe(clientId, (event) => {
        void stream.writeSSE({ data: JSON.stringify(event) });
      });
      log.debug(`Event stream opened for ${clientId}.`);
      await stream.writeSSE({
        event: "ready",
        data: JSON.stringify({
          clientId,
          epoch: deps.epoch,
        } satisfies ServerStreamReady),
      });
      while (!stream.aborted && !stream.closed) {
        await stream.sleep(EVENT_PING_MS);
        await stream.writeSSE({ event: "ping", data: "" });
      }
      unsubscribe();
      log.debug(`Event stream closed for ${clientId}.`);
    });
  });

  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));

  if (deps.webDir) {
    app.use("/*", serveStatic({ root: deps.webDir }));
    // The app uses hash routes, so every other page is the app itself.
    app.get("*", serveStatic({ root: deps.webDir, path: "index.html" }));
  }

  return app;
}
