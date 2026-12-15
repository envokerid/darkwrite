import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import {
  buildDwError,
  type DwResultAsync,
  dwErrAsync,
} from "@darkwrite/common";
import extract from "extract-zip";
import fse from "fs-extra";
import { okAsync, ResultAsync } from "neverthrow";
import log from "@/lib/log";
import type { DataPaths } from "@/lib/paths";

/** What a backup holds, and what a restore replaces. */
const RESTORED = ["darkwrite.db", "notes", "embeds"];
/** What a restore moves aside: the restored items, plus state derived from
 * them that would be stale afterwards. */
const REPLACED = [
  ...RESTORED,
  "darkwrite.db-wal",
  "darkwrite.db-shm",
  "ydocs",
  "instance.json",
];

/** Writes a request body to a file without holding it in memory. */
const saveStream = async (stream: ReadableStream<Uint8Array>, path: string) => {
  const out = createWriteStream(path);
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!out.write(value)) await once(out, "drain");
  }
  out.end();
  await finished(out);
};

const fail = (message: string) => (cause: unknown) =>
  buildDwError(message, cause instanceof Error ? cause.message : String(cause));

/**
 * Restores backups. An upload is unpacked next to the data first; the swap
 * happens on the next start, before the database opens, so nothing holds
 * the old files.
 */
export function RestoreService(paths: DataPaths) {
  const restoreDir = join(paths.DATA_DIR, ".restore");
  const stagedDir = join(restoreDir, "staged");
  const readyFile = join(restoreDir, "ready");

  /** The folder inside an unpacked backup that holds `darkwrite.db`. */
  const findRoot = async (dir: string): Promise<string | null> => {
    if (await fse.pathExists(join(dir, "darkwrite.db"))) return dir;
    const entries = await readdir(dir, { withFileTypes: true });
    const folders = entries.filter((e) => e.isDirectory());
    if (folders.length !== 1) return null;
    const inner = join(dir, folders[0].name);
    return (await fse.pathExists(join(inner, "darkwrite.db"))) ? inner : null;
  };

  /** Unpacks an uploaded backup, ready to replace the data on next start. */
  const stage = (upload: ReadableStream<Uint8Array>): DwResultAsync<void> =>
    ResultAsync.fromPromise(
      (async () => {
        await fse.remove(restoreDir);
        await fse.ensureDir(restoreDir);
        const zipPath = join(restoreDir, "upload.zip");
        await saveStream(upload, zipPath);
        await extract(zipPath, { dir: stagedDir });
        await fse.remove(zipPath);
        return findRoot(stagedDir);
      })(),
      fail("Could not read the backup."),
    ).andThen((root) => {
      if (!root) {
        void fse.remove(restoreDir);
        return dwErrAsync("This file is not a Darkwrite backup.");
      }
      return ResultAsync.fromPromise(
        fse.writeFile(readyFile, root),
        fail("Could not stage the backup."),
      );
    });

  /** Swaps in a staged backup. The replaced data is kept in a
   * `before-restore-<time>` folder. Returns whether a backup was applied. */
  const applyPending = (): DwResultAsync<boolean> =>
    ResultAsync.fromPromise(fse.pathExists(readyFile), fail("")).andThen(
      (pending) =>
        !pending
          ? okAsync(false)
          : ResultAsync.fromPromise(
              (async () => {
                const root = (await fse.readFile(readyFile, "utf8")).trim();
                const stamp = new Date().toISOString().replaceAll(":", "-");
                const aside = join(paths.DATA_DIR, `before-restore-${stamp}`);
                await fse.ensureDir(aside);
                for (const name of REPLACED) {
                  const current = join(paths.DATA_DIR, name);
                  if (await fse.pathExists(current))
                    await fse.move(current, join(aside, name));
                }
                for (const name of RESTORED) {
                  const restored = join(root, name);
                  if (await fse.pathExists(restored))
                    await fse.move(restored, join(paths.DATA_DIR, name));
                }
                await fse.remove(restoreDir);
                log.info(`Restored a backup. The old data is in ${aside}.`);
                return true;
              })(),
              fail("Could not restore the backup."),
            ),
    );

  return { stage, applyPending };
}

export type IRestoreService = ReturnType<typeof RestoreService>;

/**
 * Names this copy of the data. It changes when a backup is restored, so
 * apps that still hold edits to the old data reload instead of merging
 * them into the restored notes.
 */
export const readDataEpoch = (paths: DataPaths): DwResultAsync<string> => {
  const file = join(paths.DATA_DIR, "instance.json");
  return ResultAsync.fromPromise(
    (async () => {
      if (await fse.pathExists(file)) {
        const { epoch } = await fse.readJson(file);
        if (typeof epoch === "string") return epoch;
      }
      const epoch = randomUUID();
      await fse.writeJson(file, { epoch });
      return epoch;
    })(),
    fail("Could not read instance.json."),
  );
};
