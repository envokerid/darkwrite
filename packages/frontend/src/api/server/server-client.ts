import {
  type ApiResult,
  buildDwError,
  CLIENT_ID_HEADER,
  type DarkwriteServerAPI,
  type DwError,
  type DwResultAsync,
  type EmbedResponseDTO,
  hydrateResultAsync,
  normalizeServerUrl,
  type SerializedResult,
  type ServerConnection,
  type ServerEvent,
  type ServerHealth,
  ServerHttpPath,
  type ServerRpcRequest,
  type ServerStreamReady,
} from "@darkwrite/common";
import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { ensureLocalNetworkAccess } from "@/lib/local-network";

const unreachable = (url: string) => (cause: unknown) =>
  buildDwError(
    `Can't reach the Darkwrite server at ${url}.`,
    cause instanceof Error ? cause.message : String(cause),
  );

/** Reads a JSON `SerializedResult` body, the shape every API route returns. */
const resultOf = <T>(response: Promise<Response>, url: string) =>
  hydrateResultAsync<T, DwError>(
    response.then(async (res): Promise<SerializedResult<T, DwError>> => {
      if (res.status === 401)
        return {
          isOk: false,
          error: buildDwError("The server rejected the access token."),
        };
      if (!res.ok)
        return {
          isOk: false,
          error: buildDwError(`The server answered ${res.status}.`),
        };
      return res.json();
    }),
  ).mapErr((error) =>
    error instanceof Error ? unreachable(url)(error) : error,
  );

/** Talks to one Darkwrite server. Every note, workspace and embed call goes
 * through here; nothing is stored on this device. */
export function ServerClient(
  connection: ServerConnection,
  /** The server's data epoch when this app loaded. See `ServerHealth`. */
  epoch: string,
) {
  const base = normalizeServerUrl(connection.url);
  const auth = { Authorization: `Bearer ${connection.token}` };
  /** Names this app session, so the server does not echo our own changes
   * back to us as events. */
  const clientId = crypto.randomUUID();

  const call = <T>(method: string, ...args: unknown[]): ApiResult<T> =>
    resultOf<T>(
      fetch(base + ServerHttpPath.RPC, {
        method: "POST",
        headers: {
          ...auth,
          [CLIENT_ID_HEADER]: clientId,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ method, args } satisfies ServerRpcRequest),
      }),
      base,
    );

  const api: DarkwriteServerAPI = {
    note: {
      create: (note) => call("note.create", note),
      patchAll: (notes) => call("note.patchAll", notes),
      move: (sourceId, destinationId, placement) =>
        call("note.move", sourceId, destinationId, placement),
      reorder: (sourceId, anchorId, placement) =>
        call("note.reorder", sourceId, anchorId, placement),
      reorderFavorite: (noteId, anchorId, placement) =>
        call("note.reorderFavorite", noteId, anchorId, placement),
      delete: (id) => call("note.delete", id),
      getAllByWorkspaceId: (id) => call("note.getAllByWorkspaceId", id),
      getDocument: (id) => call("note.getDocument", id),
      setDocument: (id, doc) => call("note.setDocument", id, doc),
      clearTrash: (id) => call("note.clearTrash", id),
    },
    workspace: {
      create: (dto) => call("workspace.create", dto),
      update: (id, dto) => call("workspace.update", id, dto),
      getAll: () => call("workspace.getAll"),
      delete: (id) => call("workspace.delete", id),
    },
    embed: {
      getById: (id) => call("embed.getById", id),
      getEncoded: (ids) => call("embed.getEncoded", ids),
    },
    fileLink: {
      create: (filePath) => call("fileLink.create", filePath),
      getById: (id) => call("fileLink.getById", id),
      getAll: () => call("fileLink.getAll"),
    },
    chat: {
      getAll: () => call("chat.getAll"),
      createGroup: (group) => call("chat.createGroup", group),
      updateGroup: (patch) => call("chat.updateGroup", patch),
      deleteGroup: (id) => call("chat.deleteGroup", id),
      createThread: (thread) => call("chat.createThread", thread),
      updateThread: (patch) => call("chat.updateThread", patch),
      deleteThread: (id) => call("chat.deleteThread", id),
      getMessages: (threadId) => call("chat.getMessages", threadId),
      saveMessages: (threadId, messages) =>
        call("chat.saveMessages", threadId, messages),
      getAgentProfiles: () => call("chat.getAgentProfiles"),
      saveAgentProfiles: (profiles) => call("chat.saveAgentProfiles", profiles),
      stream: {
        start: (request) => call("chat.stream.start", request),
        // stopping is best effort: the turn ends on its own either way
        cancel: (streamId) =>
          call<void>("chat.stream.cancel", streamId)
            .orTee((error) => console.error("Could not stop the turn", error))
            .orElse(() => okAsync()),
        respondPermission: (streamId, approvalId, optionId) =>
          call("chat.stream.respondPermission", streamId, approvalId, optionId),
        respondQuestion: (streamId, questionId, answers) =>
          call("chat.stream.respondQuestion", streamId, questionId, answers),
      },
      session: {
        getCatalog: () => call("chat.session.getCatalog"),
        refreshCatalog: () => call("chat.session.refreshCatalog"),
        setConfigOption: (threadId, configId, value) =>
          call("chat.session.setConfigOption", threadId, configId, value),
      },
    },
    video: {
      getStream: (embedId) => call("video.getStream", embedId),
    },
    media: {
      getSettings: () => call("media.getSettings"),
      saveSettings: (patch) => call("media.saveSettings", patch),
    },
  };

  /** Stores a file on the server and returns its embed record. */
  const uploadEmbed = (
    file: Blob,
    fileType: string,
    workspaceId: string,
  ): ApiResult<EmbedResponseDTO> => {
    const query = new URLSearchParams({ workspaceId, fileType });
    return resultOf<EmbedResponseDTO>(
      fetch(`${base}${ServerHttpPath.EMBED_UPLOAD}?${query}`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/octet-stream" },
        body: file,
      }),
      base,
    );
  };

  /** A URL an `<img>` or a download link can open without headers. */
  const fileUrl = (path: string, params: Record<string, string> = {}) =>
    `${base}${path}?${new URLSearchParams({ ...params, token: connection.token })}`;

  /** Listens for changes other apps make. The browser reconnects on its
   * own; `onStatus` hears when the stream drops and when it is back. */
  const subscribe = (
    onEvent: (event: ServerEvent) => void,
    onStatus: (status: ServerStreamStatus) => void,
  ) => {
    const query = new URLSearchParams({ token: connection.token, clientId });
    const source = new EventSource(`${base}${ServerHttpPath.EVENTS}?${query}`);
    let opened = false;
    source.addEventListener("ready", (message) => {
      const ready: ServerStreamReady = JSON.parse(message.data);
      if (ready.epoch !== epoch) onStatus("restored");
      else onStatus(opened ? "reconnected" : "connected");
      opened = true;
    });
    source.addEventListener("message", (message) => {
      try {
        onEvent(JSON.parse(message.data));
      } catch (error) {
        console.error("Unreadable server event.", error);
      }
    });
    source.addEventListener("error", () => onStatus("offline"));
    return () => source.close();
  };

  /** Whether the server's data was replaced by a backup since this app
   * loaded. */
  const isRestored = () =>
    ResultAsync.fromPromise(
      fetch(base + ServerHttpPath.HEALTH).then(
        (res) => res.json() as Promise<ServerHealth>,
      ),
      unreachable(base),
    ).map((health) => health.epoch !== epoch);

  /** Uploads a backup. The server then restarts and replaces its data. */
  const restoreBackup = (file: Blob) =>
    ResultAsync.fromPromise(
      fetch(base + ServerHttpPath.RESTORE, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/zip" },
        body: file,
      }),
      unreachable(base),
    ).andThen((res) =>
      res.ok
        ? okAsync()
        : ResultAsync.fromSafePromise(
            res.json().catch(() => ({ error: `${res.status}` })),
          ).andThen((body: { error?: string }) =>
            errAsync(buildDwError(body.error ?? "The restore failed.")),
          ),
    );

  return {
    connection,
    clientId,
    epoch,
    isRestored,
    restoreBackup,
    api,
    subscribe,
    uploadEmbed,
    embedUrl: (id: string) =>
      fileUrl(ServerHttpPath.EMBED_FILE + encodeURIComponent(id)),
    embedDownloadUrl: (id: string) =>
      fileUrl(ServerHttpPath.EMBED_FILE + encodeURIComponent(id), {
        download: "1",
      }),
    backupUrl: () => fileUrl(ServerHttpPath.BACKUP),
    /** A file of a video's streaming copy; see `VIDEO_STREAM_FILES`. */
    videoStreamUrl: (embedId: string, file: string) =>
      fileUrl(
        `${ServerHttpPath.VIDEO_STREAM}${encodeURIComponent(embedId)}/${file}`,
      ),
  };
}

export type IServerClient = ReturnType<typeof ServerClient>;

/** `reconnected` means events may have been missed while offline.
 * `restored` means the server's data was replaced by a backup. */
export type ServerStreamStatus =
  | "connected"
  | "offline"
  | "reconnected"
  | "restored";

/** Checks that `url` is a Darkwrite server and that it takes `token`. */
export function checkServer(
  url: string,
  token: string,
): DwResultAsync<ServerHealth> {
  const base = normalizeServerUrl(url);
  const fetchSafe = (path: string, init?: RequestInit) =>
    ResultAsync.fromPromise(fetch(base + path, init), unreachable(base));

  return ensureLocalNetworkAccess(base)
    .andThen(() => fetchSafe(ServerHttpPath.HEALTH))
    .andThen((res) =>
      ResultAsync.fromPromise(res.json(), () =>
        buildDwError(`${base} is not a Darkwrite server.`),
      ),
    )
    .andThen((body: Partial<ServerHealth>) =>
      body?.name === "darkwrite" && typeof body.epoch === "string"
        ? okAsync({ ...body, epoch: body.epoch } as ServerHealth)
        : errAsync(buildDwError(`${base} is not a Darkwrite server.`)),
    )
    .andThen((health) =>
      fetchSafe(ServerHttpPath.AUTH_CHECK, {
        headers: { Authorization: `Bearer ${token}` },
      }).andThen((res) =>
        res.ok
          ? okAsync(health)
          : errAsync(buildDwError("The server rejected the access token.")),
      ),
    );
}

/** Lets the user download a file from the server, such as a backup. */
export function downloadFromServer(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
