import {
  type DarkwriteIPCBridge,
  type DarkwriteUserSettings,
  DEFAULT_THEMES,
  dwErrAsync,
  getDefaultUserSettings,
  mergeUserSettings,
  type NoteExportFormat,
  OS,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";

const SETTINGS_KEY = "dw-browser-settings";
const ONBOARDED_KEY = "dw-browser-onboarded";

const needsDesktop = (feature: string) => () =>
  dwErrAsync(`${feature} needs the Darkwrite desktop app.`);

const readSettings = (): DarkwriteUserSettings => {
  const stored = localStorage.getItem(SETTINGS_KEY);
  if (!stored) return getDefaultUserSettings();
  try {
    return mergeUserSettings(JSON.parse(stored));
  } catch {
    return getDefaultUserSettings();
  }
};

const detectOs = () => {
  const platform = navigator.userAgent.toLowerCase();
  if (platform.includes("mac")) return OS.MACOS;
  if (platform.includes("win")) return OS.WINDOWS;
  return OS.LINUX;
};

const MIME_TYPES: Record<NoteExportFormat, string> = {
  md: "text/markdown",
  html: "text/html",
  json: "application/json",
};

/** Saves text as a file through the browser's download flow. */
function downloadText(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lets the user pick files, resolving with none when they cancel. */
function pickFiles(accept: string) {
  return new Promise<File[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = accept;
    input.addEventListener("change", () =>
      resolve(Array.from(input.files ?? [])),
    );
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

const importTypeOf = (fileName: string): NoteExportFormat => {
  const name = fileName.toLowerCase();
  if (name.endsWith(".md") || name.endsWith(".markdown")) return "md";
  if (name.endsWith(".html") || name.endsWith(".htm")) return "html";
  return "json";
};

/** Stands in for the desktop app's main process when the app runs in a
 * plain browser. Settings stay in this browser; anything that needs the
 * local machine says so instead of failing silently. */
export function BrowserPlatform(): DarkwriteIPCBridge {
  return {
    note: {
      export: (content, fileType, title) => {
        downloadText(
          content,
          `${title ?? "document"}.${fileType}`,
          MIME_TYPES[fileType],
        );
        return okAsync(undefined);
      },
      exportPdf: needsDesktop("PDF export"),
      import: () =>
        ResultAsync.fromSafePromise(
          pickFiles(".md,.markdown,.html,.htm,.json"),
        ).andThen((files) =>
          ResultAsync.fromSafePromise(
            Promise.all(files.map((f) => f.text())),
          ).map((content) => ({
            content,
            type: files[0] ? importTypeOf(files[0].name) : ("html" as const),
          })),
        ),
    },
    settings: {
      getUserSettings: () => okAsync(readSettings()),
      saveUserSettings: (settings) => {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        return okAsync();
      },
    },
    theme: {
      getThemes: () => okAsync({ themes: DEFAULT_THEMES }),
      importTheme: needsDesktop("Importing themes"),
      openThemeFolder: () => okAsync(),
    },
    desktop: {
      getFontList: () => okAsync([]),
      getSystemAccentColor: needsDesktop("The system accent colour"),
      getClientInfo: () =>
        okAsync({
          version: import.meta.env.VITE_APP_VERSION ?? "web",
          isPackaged: true,
          os: detectOs(),
          nodeVersion: "",
          electronVersion: "",
        }),
      contextMenu: {
        copy: () => okAsync(),
        cut: () => okAsync(),
        paste: () => okAsync(),
        pasteWithoutFormatting: () => okAsync(),
        selectAll: () => okAsync(),
        delete: () => okAsync(),
        changeSpelling: () => okAsync(),
      },
      shell: { showItemInFolder: () => okAsync() },
      relaunch: () => {
        location.reload();
        return okAsync();
      },
    },
    backup: {
      initCache: () => okAsync(),
      pushFile: needsDesktop("Exporting a workspace as HTML"),
      finishExport: needsDesktop("Exporting a workspace as HTML"),
    },
    onboarding: {
      isNewUser: () => okAsync(localStorage.getItem(ONBOARDED_KEY) === null),
      markFinished: () => {
        localStorage.setItem(ONBOARDED_KEY, "1");
        return okAsync();
      },
    },
    fileLink: {
      pickFile: needsDesktop("Linking local files"),
      open: needsDesktop("Opening linked files"),
    },
    checkUpdate: () => okAsync(undefined),
    showAppMenu: () => okAsync(),
  };
}
