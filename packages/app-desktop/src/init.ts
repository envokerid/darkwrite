import path, { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DarkwriteIPCBridge,
  type DarkwriteUserSettings,
  type DwError,
  panic,
} from "@darkwrite/common";
import { app, BrowserWindow, dialog, shell } from "electron";
import log from "electron-log/main.js";
import { okAsync } from "neverthrow";
import { BackupApiBridge } from "./api/backup.electron";
import { setupCsp } from "./csp";
import { initDevtools } from "./debug/server";
import { initI18n, setLanguage } from "./i18n";
import { setupAPI } from "./ipc/api";
import { SettingsAPI } from "./ipc/settings.handler";
import { DesktopApiBridge } from "./lib/desktop-integration";
import { isDev } from "./lib/dev";
import { DocumentFileStore } from "./lib/document-store";
import { CURRENT_VERSION, OnboardingService } from "./lib/onboarding-state";
import { Paths } from "./lib/paths";
import { updateCheckHandler } from "./lib/update";
import { FileLinkAPI } from "./link/file-link.handler";
import { initAppMenu, showAppMenu } from "./menu";
import { webcontentsUrl } from "./metadata.json";
import { NoteFileAPI } from "./note/note-file.handler";
import { SettingsService } from "./settings/settings.service";
import { ThemeAPI } from "./theme/theme.handler";
import { ThemeService } from "./theme/theme.service";
import { type HandlerImplements, handler } from "./types";
import {
  constructWindow,
  setupWindowEvents as setupBrowserWindowEvents,
} from "./window";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_SERVER_URL =
  process.env.ELECTRON_RENDERER_URL ?? "http://localhost:5173";

let win: BrowserWindow | null;

const bail = (msg: string | DwError): never => {
  log.error("== INITIALIZATION FAILURE ==");
  dialog.showErrorBox(
    "Darkwrite failed to start",
    typeof msg === "string" ? msg : `${msg.message} cause:${String(msg.cause)}`,
  );
  app.quit();
  panic(typeof msg === "string" ? msg : `${msg.message} cause:${msg.cause}`);
};

async function showMainWindow(
  settings: DarkwriteUserSettings,
  background: string,
  getServerUrl: () => string | null,
) {
  win = new BrowserWindow(constructWindow(settings, background));

  setupBrowserWindowEvents(win);

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  setupCsp(getServerUrl);
  if (isDev()) {
    await win.loadURL(DEV_SERVER_URL);
  } else {
    win.loadFile(join(__dirname, webcontentsUrl));
  }
  initAppMenu();
}

function setupWindowEvents() {
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
      win = null;
    }
  });

  app.on("second-instance", () => {
    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

export async function init() {
  log.initialize();
  log.transports.file.level = isDev() ? "debug" : "info";

  const onboardingService = OnboardingService(
    Paths.ONBOARD_FLAG_PATH,
    Paths.VERSION_FLAG_PATH,
  );

  // notes, chats and file links live on the Darkwrite server, so the desktop
  // app keeps no database of its own
  const initializationResult = await Paths.initialize()
    .orElse((err) => bail(err))
    .andThen(() => onboardingService.markVersionMigrated(CURRENT_VERSION));

  if (initializationResult.isErr()) {
    bail(initializationResult.error);
  }

  const themeStore = DocumentFileStore(Paths.THEME_DIR);
  const settingsService = SettingsService(Paths.SETTINGS_PATH);
  const themeService = ThemeService(themeStore, settingsService.getSettings);
  const apiBridge: HandlerImplements<DarkwriteIPCBridge> = {
    theme: ThemeAPI(themeService),
    desktop: DesktopApiBridge,
    fileLink: FileLinkAPI(),
    backup: BackupApiBridge,
    settings: SettingsAPI(settingsService, (settings) => {
      if (setLanguage(settings.client.language)) initAppMenu();
    }),
    note: NoteFileAPI(),
    checkUpdate: updateCheckHandler,
    showAppMenu: handler(() => {
      showAppMenu();
      return okAsync();
    }),
    onboarding: onboardingService.ipcHandlers,
  };

  setupAPI(apiBridge);

  await settingsService.loadFromFile().orElse(bail);

  // must happen after settings are loaded and before the menu is built
  initI18n(settingsService.getSettings().client.language);

  // We change the session data directory to avoid polluting user data any further
  app.setPath("sessionData", Paths.SESSION_DATA_DIR);
  setupWindowEvents();

  const getServerUrl = () =>
    settingsService.getSettings().client.server?.url ?? null;
  showMainWindow(
    settingsService.getSettings(),
    themeService.getDefaultWindowBackground(),
    getServerUrl,
  );
  if (isDev()) initDevtools(1200);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0)
      showMainWindow(
        settingsService.getSettings(),
        themeService.getDefaultWindowBackground(),
        getServerUrl,
      );
  });
}
