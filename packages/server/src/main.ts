import { readFileSync } from "node:fs";
import { Server as HttpServer } from "node:http";
import { join } from "node:path";
import { DwError, ServerHttpPath } from "@darkwrite/common";
import { serve } from "@hono/node-server";
import { BackupService } from "./backup/backup.service";
import { RestoreService, readDataEpoch } from "./backup/restore.service";
import { AgentProfileService } from "./chat/agent-profile.service";
import { ChatAPI } from "./chat/chat.handler";
import { ChatService } from "./chat/chat.service";
import { ChatStreamService } from "./chat/chat-stream.service";
import { CollabService } from "./collab/collab.service";
import { readConfig } from "./config";
import { migrateWithSnapshot, openDatabase } from "./db";
import { EmbedAPI } from "./embed/embed.handler";
import { EmbedService } from "./embed/embed.service";
import { EventHub } from "./events/event-hub";
import { createApp } from "./http/app";
import { FileBlobStore } from "./lib/blob-store";
import { DocumentFileStore } from "./lib/document-store";
import { ensureDirs } from "./lib/fs";
import log from "./lib/log";
import { DataPaths } from "./lib/paths";
import { SerialQueue } from "./lib/serial-queue";
import { FileLinkAPI } from "./link/file-link.handler";
import { FileLinkService } from "./link/file-link.service";
import { MediaAPI } from "./media/media.handler";
import { MediaGenerationService } from "./media/media-generation.service";
import { MediaSettingsService } from "./media/media-settings.service";
import { ModelSchemaService } from "./media/model-schema.service";
import { NoteAPI } from "./note/note.handler";
import { NoteService } from "./note/note.service";
import { NoteQueryService } from "./note/note-query.service";
import { MediaTools } from "./notes-mcp/media-tools";
import { NoteMarkdown } from "./notes-mcp/note-markdown";
import { NotesTools } from "./notes-mcp/notes-tools";
import { DocumentService } from "./service/document.service";
import { VideoAPI } from "./video/video.handler";
import { VideoStreamService } from "./video/video-stream.service";
import { WorkspaceAPI } from "./workspace/workspace.handler";
import { WorkspaceService } from "./workspace/workspace.service";

/** The version in package.json, which sits next to `dist/` both in the
 * source tree and in the Docker image. */
const VERSION: string = (() => {
  try {
    const pkg = readFileSync(join(import.meta.dirname, "../package.json"));
    return JSON.parse(pkg.toString()).version ?? "dev";
  } catch {
    return "dev";
  }
})();

function fail(message: string): never {
  log.error(message);
  process.exit(1);
}

/** An address this process can reach itself on. */
const loopbackHost = (host: string) =>
  host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;

/** How long shutdown waits for open requests before it gives up. */
const SHUTDOWN_GRACE_MS = 5000;

async function main() {
  const config = readConfig().match(
    (c) => c,
    (e) => fail(DwError.stringify(e)),
  );
  const paths = DataPaths(config.dataDir);

  // before the folders are made, since a restore moves some of them aside
  const restored = await RestoreService(paths).applyPending();
  if (restored.isErr()) fail(DwError.stringify(restored.error));

  const dirs = await ensureDirs(
    paths.DATA_DIR,
    paths.NOTE_CONTENTS_DIR,
    paths.EMBED_DIR,
    paths.YDOC_DIR,
    paths.CHAT_WORKSPACES_DIR,
  );
  if (dirs.isErr()) fail(DwError.stringify(dirs.error));
  const epoch = await readDataEpoch(paths);
  if (epoch.isErr()) fail(DwError.stringify(epoch.error));

  const db = openDatabase(paths.DB_PATH);
  await migrateWithSnapshot(db, paths.DB_PATH, config.migrationsDir);

  const documentService = DocumentService(
    DocumentFileStore(paths.NOTE_CONTENTS_DIR),
    FileBlobStore(paths.YDOC_DIR),
  );
  const embedService = EmbedService(db, FileBlobStore(paths.EMBED_DIR));
  const videoStreams = VideoStreamService({
    dir: paths.VIDEO_STREAMS_DIR,
    embeds: embedService,
  });
  const cleaned = await videoStreams.cleanUp();
  if (cleaned.isErr()) fail(DwError.stringify(cleaned.error));
  const workspaceService = WorkspaceService(db, documentService);
  const noteService = NoteService(db, documentService);

  const workspaces = await workspaceService.initializeDefaultWorkspace();
  if (workspaces.isErr()) fail(DwError.stringify(workspaces.error));

  const events = EventHub();
  const collab = CollabService({
    token: config.token,
    epoch: epoch.value,
    documentService,
    noteExists: async (id) =>
      (await noteService.findById(id)).map(Boolean).unwrapOr(false),
    onStored: (id) => {
      noteService.setModificationDate(id, new Date());
    },
  });
  const chatService = ChatService(db);
  const agentProfiles = AgentProfileService(paths.CHAT_AGENTS_PATH);
  const loaded = await agentProfiles.load();
  if (loaded.isErr()) fail(DwError.stringify(loaded.error));
  const mediaSettings = MediaSettingsService(paths.MEDIA_SETTINGS_PATH);
  const mediaLoaded = await mediaSettings.load();
  if (mediaLoaded.isErr()) fail(DwError.stringify(mediaLoaded.error));
  const chatStreams = ChatStreamService({
    chatService,
    agentProfiles,
    workspacesDir: paths.CHAT_WORKSPACES_DIR,
    clientVersion: VERSION,
    // chat agents read and edit notes through the server's own MCP endpoint
    mcpServers: [
      {
        type: "http",
        name: "darkwrite-notes",
        url: `http://${loopbackHost(config.host)}:${config.port}${ServerHttpPath.MCP}`,
        headers: [{ name: "Authorization", value: `Bearer ${config.token}` }],
      },
    ],
    broadcast: (state) => events.publish({ type: "chat.session", state }),
    broadcastCatalog: (catalog) =>
      events.publish({ type: "chat.catalog", catalog }),
  });
  // start the agents now, so their settings are known before a chat opens
  chatStreams.warmUp();

  const noteApi = NoteAPI({
    noteService,
    noteQueryService: NoteQueryService(db),
    collab,
    events,
    queue: SerialQueue(),
  });
  const workspaceApi = WorkspaceAPI(workspaceService, events);
  const notesApi = { note: noteApi, workspace: workspaceApi };

  const app = createApp({
    token: config.token,
    version: VERSION,
    api: {
      note: noteApi,
      workspace: workspaceApi,
      embed: EmbedAPI(embedService),
      fileLink: FileLinkAPI(FileLinkService(db), events),
      chat: ChatAPI({
        chatService,
        streamService: chatStreams,
        agentProfiles,
        events,
      }),
      media: MediaAPI(mediaSettings),
      video: VideoAPI(videoStreams),
    },
    videoStreams,
    notesTools: NotesTools(notesApi, NoteMarkdown()),
    mediaTools: MediaTools({
      api: notesApi,
      settings: mediaSettings,
      schemas: ModelSchemaService({ settings: mediaSettings }),
      generation: MediaGenerationService({
        settings: mediaSettings,
        embeds: embedService,
        // agents may pass files from their chat folders as references
        readableDirs: [paths.CHAT_WORKSPACES_DIR],
        // start streaming copies right away, so they are ready when opened
        onSaved: (file) => {
          if (file.mediaType.startsWith("video/"))
            videoStreams.status(file.embedId);
        },
      }),
    }),
    embedService,
    backupService: BackupService(db, paths, collab),
    events,
    restoreService: RestoreService(paths),
    onRestoreStaged: () => setTimeout(restart, 500),
    epoch: epoch.value,
    webDir: config.webDir,
  });

  const server = serve(
    { fetch: app.fetch, port: config.port, hostname: config.host },
    (info) => {
      log.info(`Darkwrite server ${VERSION} on ${info.address}:${info.port}`);
      log.info(`Data folder: ${paths.DATA_DIR}`);
      if (config.webDir) log.info(`Serving the web app from ${config.webDir}`);
    },
  );

  // plain HTTP: TLS is left to a reverse proxy
  if (server instanceof HttpServer) collab.attach(server);

  // a supervisor (Docker's restart policy) starts the server again, and the
  // staged backup is applied before the database opens
  const restart = () => {
    log.info("Restarting to restore a backup.");
    shutdown();
  };

  const shutdown = () => {
    log.info("Shutting down.");
    collab.close();
    chatStreams.dispose();
    server.close(() => {
      db.$client.close();
      process.exit(0);
    });
    // event streams and editing sockets stay open until they are cut
    if (server instanceof HttpServer) server.closeAllConnections();
    setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => fail(`Startup failed: ${String(error)}`));
