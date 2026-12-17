import {
  type CheckUpdateFn,
  type DarkwriteIPCBridge,
  hydrateResultAsync,
  type IBackupAPI,
  type IChatAPI,
  type IDesktopAPI,
  type IDesktopFileLinkAPI,
  type IEmbedAPI,
  type IFileLinkAPI,
  type IMediaAPI,
  type INoteAPI,
  type INoteFileAPI,
  type IOnboardingAPI,
  type ISettingsAPI,
  type IThemeAPI,
  type IVideoAPI,
  type IWorkspaceAPI,
  type ServerConnection,
} from "@darkwrite/common";
import _ from "lodash";
import { BrowserPlatform } from "./browser/browser-platform";
import { EmbedAdapter } from "./server/embed-adapter";
import { FileLinkAdapter } from "./server/file-link-adapter";
import { type IServerClient, ServerClient } from "./server/server-client";

function resultHydrationMiddleware(api: typeof window.api) {
  const clone = _.cloneDeepWith(api, (value) => {
    if (_.isFunction(value))
      return (...args: unknown[]) => hydrateResultAsync(value(...args));
    else return undefined;
  });
  return clone as DarkwriteIPCBridge;
}

/** Every call the app makes. Notes, workspaces and embeds go to the
 * Darkwrite server once {@link DarkwriteAPIClient.connect} has run.
 * Everything else stays on this device: the desktop app's main process, or
 * browser stand-ins when the app runs in a browser. */
// biome-ignore lint/complexity/noStaticOnlyClass: we want this as a namespace
export class DarkwriteAPIClient {
  static note: INoteAPI & INoteFileAPI;
  static embed: IEmbedAPI;
  static workspace: IWorkspaceAPI;
  static settings: ISettingsAPI;
  static theme: IThemeAPI;
  static desktop: IDesktopAPI;
  static onboarding: IOnboardingAPI;
  static backup: IBackupAPI;
  static fileLink: IFileLinkAPI;
  static checkUpdate: CheckUpdateFn;
  static chat: IChatAPI;
  static media: IMediaAPI;
  static video: IVideoAPI;
  static showAppMenu: DarkwriteIPCBridge["showAppMenu"];
  /** The server this app is connected to. Set by `connect`. */
  static server: IServerClient;

  private static noteFiles: INoteFileAPI;
  private static deviceFileLinks: IDesktopFileLinkAPI;

  /** Sets up the calls that run on this device. Call once, before
   * anything else. */
  static initialize() {
    const api = window.isElectron
      ? resultHydrationMiddleware(window.api)
      : BrowserPlatform();
    DarkwriteAPIClient.noteFiles = api.note;
    DarkwriteAPIClient.settings = api.settings;
    DarkwriteAPIClient.theme = api.theme;
    DarkwriteAPIClient.desktop = api.desktop;
    DarkwriteAPIClient.onboarding = api.onboarding;
    DarkwriteAPIClient.backup = api.backup;
    DarkwriteAPIClient.deviceFileLinks = api.fileLink;
    DarkwriteAPIClient.checkUpdate = api.checkUpdate;
    DarkwriteAPIClient.showAppMenu = api.showAppMenu;
  }

  /** Points note, workspace, embed and chat calls at a Darkwrite server. */
  static connect(connection: ServerConnection, epoch: string) {
    const server = ServerClient(connection, epoch);
    DarkwriteAPIClient.server = server;
    DarkwriteAPIClient.note = {
      ...server.api.note,
      ...DarkwriteAPIClient.noteFiles,
    };
    DarkwriteAPIClient.workspace = server.api.workspace;
    DarkwriteAPIClient.embed = EmbedAdapter(server);
    DarkwriteAPIClient.chat = server.api.chat;
    DarkwriteAPIClient.media = server.api.media;
    DarkwriteAPIClient.video = server.api.video;
    DarkwriteAPIClient.fileLink = FileLinkAdapter(
      server,
      DarkwriteAPIClient.deviceFileLinks,
    );
  }
}
