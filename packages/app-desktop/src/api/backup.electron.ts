import { join } from "node:path";
import {
  buildDwError,
  type DwResultAsync,
  type IBackupAPI,
} from "@darkwrite/common";
import fse from "fs-extra";
import { ResultAsync } from "neverthrow";
import { zip } from "zip-a-folder";
import { type HandlerImplements, handler } from "@/types";
import { rmIfExists } from "../lib/fs";
import { logError } from "../lib/log";
import { EXPORTER_CACHE_DIR } from "../lib/paths";
import { saveFile } from "./dialog";

/**
 * APIs to perform a complete workspace export.
 * To export the entire workspace, a cache must be initialized first.
 * After the cache is ready, HTML documents sent from the renderer are stored in this cache directory.
 * When all documents are cached, `finishExport()` method compresses the cache directory and shows a save dialog.
 * Following the save operation, the cache directory gets cleared.
 */
export const HTMLExporterAPI = {
  async initializeExporterCache() {
    try {
      await rmIfExists(EXPORTER_CACHE_DIR);
      await fse.ensureDir(EXPORTER_CACHE_DIR);
    } catch (error) {
      logError(error);
    }
  },
  async pushToExporterCache(filename: string, content: string) {
    if (!(await fse.pathExists(EXPORTER_CACHE_DIR))) {
      throw new Error("Export cache was not initialized.");
    }
    await fse.writeFile(join(EXPORTER_CACHE_DIR, filename), content);
  },
  async finishExport() {
    try {
      if (!(await fse.pathExists(EXPORTER_CACHE_DIR))) {
        throw new Error("Export cache was not initialized.");
      }
      const { canceled, path } = await saveFile({
        buttonLabel: "Export",
        title: "Save your notes",
        defaultPath: "Workspace.zip",
      });
      if (canceled || !path) return;
      await zip(EXPORTER_CACHE_DIR, path);
      await fse.rm(EXPORTER_CACHE_DIR, { recursive: true, force: true });
    } catch (error) {
      logError(error);
    }
  },
};

function beginHtmlExport() {
  return ResultAsync.fromSafePromise(HTMLExporterAPI.initializeExporterCache());
}

function addHtml(filename: string, content: string): DwResultAsync<void> {
  return ResultAsync.fromPromise(
    HTMLExporterAPI.pushToExporterCache(filename, content),
    () => buildDwError("Not ready to export HTML files."),
  );
}

function finishHtmlExport() {
  return ResultAsync.fromSafePromise(HTMLExporterAPI.finishExport());
}

export const BackupApiBridge: HandlerImplements<IBackupAPI> = {
  initCache: handler(beginHtmlExport),
  pushFile: handler(addHtml),
  finishExport: handler(finishHtmlExport),
};
