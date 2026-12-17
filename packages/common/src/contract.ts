import type { ResultAsync } from "neverthrow";
import type {
  ChatAgentCatalog,
  ChatAgentProfile,
  ChatAnswerValue,
  ChatConfigValue,
  ChatGroup,
  ChatGroupPatch,
  ChatListResponseDTO,
  ChatSessionState,
  ChatStreamStartRequest,
  ChatThread,
  ChatThreadPatch,
  DarkwriteChatMessage,
} from "./chat";
import type {
  DarkwriteDesktopClientInfo,
  UpdateServerResponse,
} from "./client";
import type { NativeContextMenuData } from "./context-menu";
import type { CreateEmbedDTO } from "./dto/request/embed.request";
import type {
  CreateWorkspaceDTO,
  UpdateWorkspaceDTO,
} from "./dto/request/workspace.request";
import type { ThemesResponseDTO } from "./dto/response/theme.response";
import type { EmbedResponseDTO } from "./embed";
import type { Font } from "./font";
import type { FileLinkMetadata } from "./link";
import type { IMediaAPI } from "./media";
import type {
  Note,
  NoteContentResponseDTO,
  NoteExportFormat,
  NoteImportResult,
  NotePartial,
  NotesResponseDTO,
  ParentId,
} from "./note";
import type { LayerPlacement, RelativePlacement } from "./note-tree";
import type { PageSize } from "./pdf";
import type { DwError, DwResultAsync } from "./result";
import type { DarkwriteUserSettings } from "./settings";
import type { IVideoAPI } from "./video-stream";
import type { WorkspaceResponseDTO, WorkspacesResponseDTO } from "./workspace";

export type ApiResult<T> = ResultAsync<T, DwError>;
export type NoReturn = ResultAsync<void, never>;

export interface INoteAPI {
  /**
   * Save a newly created note. The server puts it at the end of its layer,
   * whatever `orderHint` it came with, and returns it as stored.
   */
  create: (note: Note) => ApiResult<Note>;

  /** Moves a note to the start or end of the layer under `destinationId`.
   * @returns the patches the server applied. */
  move: (
    sourceId: string,
    destinationId: ParentId,
    placement: LayerPlacement,
  ) => ApiResult<NotePartial[]>;

  /** Places a note right above or below `anchorId`.
   * @returns the patches the server applied. */
  reorder: (
    sourceId: string,
    anchorId: string,
    placement: RelativePlacement,
  ) => ApiResult<NotePartial[]>;

  /** Favorites a note next to `anchorId`, or at the end with no anchor.
   * @returns the patches the server applied. */
  reorderFavorite: (
    noteId: string,
    anchorId: string | undefined,
    placement: RelativePlacement,
  ) => ApiResult<NotePartial[]>;

  patchAll: (notes: NotePartial[]) => ApiResult<void>;

  /**
   * **PERMANENTLY** deletes a note. This is **NOT** the same as moving to trash. If you
   * want to move a note to the trash can, do an update request with `isTrashed`.
   * @remarks This action is irreversible.
   * @param id
   * @returns
   */
  delete: (id: string) => ApiResult<void>;

  /**
   * @param workspaceId
   * @returns all notes in a workspace.
   */
  getAllByWorkspaceId: (workspaceId: string) => ApiResult<NotesResponseDTO>;

  getDocument: (id: string) => ApiResult<NoteContentResponseDTO>;

  setDocument: (id: string, serializedDocument: string) => ApiResult<void>;

  clearTrash: (workspaceId: string) => ApiResult<void>;
}

/** Note calls that need the local machine: save and open dialogs. They run
 * in the desktop app, never on the server. */
export interface INoteFileAPI {
  /** @returns the file path of the exported PDF, or undefined if the export was cancelled. */
  export: (
    fileContent: string,
    fileType: NoteExportFormat,
    title?: string,
  ) => ApiResult<string | undefined>;

  /** @returns the file path of the exported PDF, or undefined if the export was cancelled. */
  exportPdf: (
    html: string,
    title?: string,
    pageSize?: PageSize,
  ) => ApiResult<string | undefined>;
  import: () => ApiResult<NoteImportResult>;
}

export interface IWorkspaceAPI {
  create: (dto: CreateWorkspaceDTO) => ApiResult<WorkspaceResponseDTO>;
  update: (
    id: string,
    dto: UpdateWorkspaceDTO,
  ) => ApiResult<WorkspaceResponseDTO>;
  getAll: () => ApiResult<WorkspacesResponseDTO>;
  delete: (id: string) => ApiResult<void>;
}

export interface IEmbedAPI {
  create: (dto: CreateEmbedDTO) => ApiResult<EmbedResponseDTO>;
  getById: (id: string) => ApiResult<EmbedResponseDTO>;
  getEncoded: (ids: string[]) => ApiResult<Record<string, string>>;
  download: (id: string) => ApiResult<void>;
}

export interface ISettingsAPI {
  getUserSettings: () => ApiResult<DarkwriteUserSettings>;
  saveUserSettings: (settings: DarkwriteUserSettings) => NoReturn;
}

export interface IThemeAPI {
  getThemes: () => ApiResult<ThemesResponseDTO>;
  importTheme: () => ApiResult<void>;
  openThemeFolder: () => NoReturn;
}

export interface IContextMenuAPI {
  copy: () => NoReturn;
  cut: () => NoReturn;
  paste: () => NoReturn;
  /** May be referred as "paste and match style" in some platforms. */
  pasteWithoutFormatting: () => NoReturn;
  selectAll: () => NoReturn;
  delete: () => NoReturn;
  changeSpelling: (suggestion: string) => NoReturn;
}

export interface IShellAPI {
  showItemInFolder: (filePath: string) => NoReturn;
}

export interface IDesktopAPI {
  getFontList: () => ApiResult<Font[]>;
  getSystemAccentColor: () => ApiResult<string>;
  getClientInfo: () => ApiResult<DarkwriteDesktopClientInfo>;
  contextMenu: IContextMenuAPI;
  shell: IShellAPI;
  relaunch: () => NoReturn;
}

/** Builds the HTML export of a workspace in a local folder, then zips it.
 * Backups of the server's data go through the server, not this API. */
export interface IBackupAPI {
  pushFile: (filename: string, content: string) => ApiResult<void>;
  finishExport: () => ApiResult<void>;
  initCache: () => NoReturn;
}

export type CheckUpdateFn = () => DwResultAsync<
  UpdateServerResponse | undefined
>;

export interface IOnboardingAPI {
  isNewUser: () => ApiResult<boolean>;
  markFinished: () => ApiResult<void>;
}

/** File link records, kept on the server so every device sees them. The
 * file itself stays on the computer it was linked from. */
export interface IServerFileLinkAPI {
  create: (filePath: string) => ApiResult<FileLinkMetadata>;
  getById: (id: string) => ApiResult<FileLinkMetadata>;
  getAll: () => ApiResult<FileLinkMetadata[]>;
}

/** The parts of file links only the desktop app can do. */
export interface IDesktopFileLinkAPI {
  /** Opens a file picker. Returns the chosen path, or null if cancelled. */
  pickFile: () => ApiResult<string | null>;
  /** Opens a file in the OS default application. Fails when the file is not
   * on this computer. */
  open: (filePath: string) => ApiResult<void>;
}

/** File links as the app uses them: records from the server, picking and
 * opening on this device. */
export interface IFileLinkAPI {
  /** Opens a file picker, creates a linked file record, and returns its metadata. Returns null if the dialog was cancelled. */
  pickAndCreate: () => ApiResult<FileLinkMetadata | null>;
  /** Creates a linked file record from the given absolute file path. */
  createFromPath: (filePath: string) => ApiResult<FileLinkMetadata>;
  getById: (id: string) => ApiResult<FileLinkMetadata>;
  /** Opens the linked file in the OS default application. */
  openById: (id: string) => NoReturn;
  getAll: () => ApiResult<FileLinkMetadata[]>;
}

export interface IChatStreamAPI {
  /** Starts an agent turn. Chunks arrive through
   * `WindowEvents.onChatStreamEvent` with the same `streamId`. Resolves once
   * the turn has been handed to the agent, not when it ends. */
  start: (request: ChatStreamStartRequest) => ApiResult<void>;
  cancel: (streamId: string) => NoReturn;
  /** Answers a permission request the agent raised during a turn. Pass
   * `null` to cancel the request. */
  respondPermission: (
    streamId: string,
    approvalId: string,
    optionId: string | null,
  ) => ApiResult<void>;
  /** Answers a question the agent asked during a turn. Pass `null` to
   * decline it. */
  respondQuestion: (
    streamId: string,
    questionId: string,
    answers: Record<string, ChatAnswerValue> | null,
  ) => ApiResult<void>;
}

/** The agent session behind a thread. A session opens with the thread's
 * first message and is pushed to the renderer through
 * `WindowEvents.onChatSessionState`. */
export interface IChatSessionAPI {
  /** What each agent offers, as far as it is known yet. Later changes
   * arrive through `WindowEvents.onChatAgentCatalog`. */
  getCatalog: () => ApiResult<ChatAgentCatalog>;
  /** Asks every agent again, with a fresh process. */
  refreshCatalog: () => ApiResult<ChatAgentCatalog>;
  /** Changes a setting, such as the model, of the thread's session. Does
   * not open a session: without one this does nothing and returns null, and
   * the setting is applied when the session opens. */
  setConfigOption: (
    threadId: string,
    configId: string,
    value: ChatConfigValue,
  ) => ApiResult<ChatSessionState | null>;
}

export interface IChatAPI {
  getAll: () => ApiResult<ChatListResponseDTO>;
  createGroup: (group: ChatGroup) => ApiResult<void>;
  updateGroup: (patch: ChatGroupPatch) => ApiResult<void>;
  /** Deletes the group with its threads and messages. The General group
   * cannot be deleted. */
  deleteGroup: (id: string) => ApiResult<void>;
  createThread: (thread: ChatThread) => ApiResult<void>;
  updateThread: (patch: ChatThreadPatch) => ApiResult<void>;
  /** Deletes the thread with its messages. */
  deleteThread: (id: string) => ApiResult<void>;
  getMessages: (threadId: string) => ApiResult<DarkwriteChatMessage[]>;
  /** Replaces every stored message of the thread. */
  saveMessages: (
    threadId: string,
    messages: DarkwriteChatMessage[],
  ) => ApiResult<void>;
  getAgentProfiles: () => ApiResult<ChatAgentProfile[]>;
  saveAgentProfiles: (profiles: ChatAgentProfile[]) => ApiResult<void>;
  stream: IChatStreamAPI;
  session: IChatSessionAPI;
}

/** Embed calls the Darkwrite server takes over RPC. Uploads and file bytes
 * go through plain HTTP instead; see `ServerHttpPath`. This is decorated
 * with IEmbedAPI on the frontend. */
export interface IServerEmbedAPI {
  getById: (id: string) => ApiResult<EmbedResponseDTO>;
  getEncoded: (ids: string[]) => ApiResult<Record<string, string>>;
}

/** Everything the Darkwrite server answers at `POST /rpc`. A call names a
 * method by its dotted path, such as `note.create`. */
export type DarkwriteServerAPI = {
  note: INoteAPI;
  workspace: IWorkspaceAPI;
  embed: IServerEmbedAPI;
  chat: IChatAPI;
  fileLink: IServerFileLinkAPI;
  media: IMediaAPI;
  video: IVideoAPI;
};

/** What the desktop app's main process serves over IPC. Notes,
 * workspaces, embeds and chats live on the Darkwrite server instead; see
 * {@link DarkwriteServerAPI}. */
export type DarkwriteIPCBridge = {
  note: INoteFileAPI;
  settings: ISettingsAPI;
  theme: IThemeAPI;
  desktop: IDesktopAPI;
  backup: IBackupAPI;
  onboarding: IOnboardingAPI;
  fileLink: IDesktopFileLinkAPI;
  checkUpdate: CheckUpdateFn;
  showAppMenu: () => NoReturn;
};

export interface WindowEvents {
  onEnterFullScreen: (callback: () => void) => void;
  onExitFullScreen: (callback: () => void) => void;
  onContextMenu: (callback: (data: NativeContextMenuData) => void) => void;
  menu: {
    onCreateNote: (callback: () => void) => void;
  };
}
