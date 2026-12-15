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
  ChatStreamEvent,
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
import type {
  Note,
  NoteContentResponseDTO,
  NoteExportFormat,
  NoteImportResult,
  NotePartial,
  NotesResponseDTO,
} from "./note";
import type { PageSize } from "./pdf";
import type { DwError, DwResultAsync } from "./result";
import type { DarkwriteUserSettings } from "./settings";
import type { WorkspaceResponseDTO, WorkspacesResponseDTO } from "./workspace";

export type ApiResult<T> = ResultAsync<T, DwError>;
export type NoReturn = ResultAsync<void, never>;

export interface INoteAPI {
  /**
   * Save a newly created note.
   */
  create: (note: Note) => ApiResult<void>;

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

export interface IBackupAPI {
  performBackup: () => ApiResult<void>;
  pushFile: (filename: string, content: string) => ApiResult<void>;
  finishExport: () => ApiResult<void>;
  chooseArchive: () => ResultAsync<string | null, never>;
  restoreBackup: (archivePath: string) => ApiResult<void>;
  initCache: () => NoReturn;
}

export type CheckUpdateFn = () => DwResultAsync<
  UpdateServerResponse | undefined
>;

export interface IOnboardingAPI {
  isNewUser: () => ApiResult<boolean>;
  markFinished: () => ApiResult<void>;
}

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

/** Desktop specific bridge. This is decorated with IEmbedAPI on the frontend */
export interface DesktopEmbedAPI {
  createFromLocalFile: (
    filePath: string,
    workspaceId: string,
  ) => ApiResult<EmbedResponseDTO>;
  createFromArrayBuffer: (
    buffer: ArrayBuffer,
    filetype: string,
    workspaceId: string,
  ) => ApiResult<EmbedResponseDTO>;
  getById: (id: string) => ApiResult<EmbedResponseDTO>;
  getEncoded: (ids: string[]) => ApiResult<Record<string, string>>;
  download: (id: string) => NoReturn;
}

export type DarkwriteIPCBridge = {
  note: INoteAPI;
  workspace: IWorkspaceAPI;
  embed: DesktopEmbedAPI;
  settings: ISettingsAPI;
  theme: IThemeAPI;
  desktop: IDesktopAPI;
  backup: IBackupAPI;
  onboarding: IOnboardingAPI;
  fileLink: IFileLinkAPI;
  chat: IChatAPI;
  checkUpdate: CheckUpdateFn;
  showAppMenu: () => NoReturn;
};

export interface WindowEvents {
  onEnterFullScreen: (callback: () => void) => void;
  onExitFullScreen: (callback: () => void) => void;
  onContextMenu: (callback: (data: NativeContextMenuData) => void) => void;
  /** Fired whenever a file link is created in any window, so every
   * window can keep its in-memory file link list in sync. */
  onFileLinkCreated: (callback: (link: FileLinkMetadata) => void) => void;
  /** Fired for every chunk of a running chat turn, and once when it ends. */
  onChatStreamEvent: (callback: (event: ChatStreamEvent) => void) => void;
  onChatSessionState: (callback: (state: ChatSessionState) => void) => void;
  onChatAgentCatalog: (callback: (catalog: ChatAgentCatalog) => void) => void;
  menu: {
    onCreateNote: (callback: () => void) => void;
  };
}
