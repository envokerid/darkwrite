import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { buildDwError, type DwResultAsync } from "@darkwrite/common";
import { sql } from "drizzle-orm";
import fse from "fs-extra";
import { ResultAsync } from "neverthrow";
import { zip } from "zip-a-folder";
import type { ICollabService } from "@/collab/collab.service";
import type { DatabaseType } from "@/db";
import type { DataPaths } from "@/lib/paths";

export interface BackupArchive {
  path: string;
  /** Deletes the archive and its working folder. */
  dispose: () => Promise<void>;
}

/** Zips the server's data into the same layout as a desktop backup. */
export function BackupService(
  db: DatabaseType,
  paths: DataPaths,
  collab: Pick<ICollabService, "saveAll">,
) {
  // notes open for live editing are saved first, so their JSON is current
  const create = (): DwResultAsync<BackupArchive> =>
    collab.saveAll().andThen(() => archive());

  const archive = (): DwResultAsync<BackupArchive> =>
    ResultAsync.fromPromise(
      (async () => {
        const work = await mkdtemp(join(tmpdir(), "darkwrite-backup-"));
        const dispose = () => rm(work, { recursive: true, force: true });
        try {
          const folder = join(work, "data");
          await fse.ensureDir(folder);
          // VACUUM INTO writes a consistent copy even while clients write.
          const target = join(folder, "darkwrite.db").replaceAll("'", "''");
          await db.run(sql.raw(`VACUUM INTO '${target}'`));
          for (const dir of [paths.NOTE_CONTENTS_DIR, paths.EMBED_DIR])
            if (await fse.pathExists(dir))
              await fse.copy(dir, join(folder, basename(dir)));
          const archive = join(work, "darkwrite-backup.zip");
          await zip(folder, archive);
          return { path: archive, dispose };
        } catch (error) {
          await dispose();
          return Promise.reject(error);
        }
      })(),
      (error) => buildDwError("Could not create a backup.", String(error)),
    );

  return { create };
}

export type IBackupService = ReturnType<typeof BackupService>;
