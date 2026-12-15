import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import fse from "fs-extra";
import log from "@/lib/log";
import type { DatabaseType } from "./data-source";

/** The migrations in the source tree. The desktop app owns them until the
 * chats move to the server, so both apply the same history. */
const SOURCE_MIGRATIONS_DIR = join(
  import.meta.dirname,
  "../../../app-desktop/drizzle",
);

/** Applies the Drizzle SQL migrations to the given connection. */
export async function applySqlMigrations(
  db: DatabaseType,
  migrationsFolder = process.env.DARKWRITE_MIGRATIONS_DIR ??
    SOURCE_MIGRATIONS_DIR,
): Promise<DatabaseType> {
  await migrate(db, { migrationsFolder });
  return db;
}

/** Migrates the database, keeping a copy of the file until the migration
 * succeeds. When it fails, the copy stays next to the database and the
 * error is thrown on. */
export async function migrateWithSnapshot(
  db: DatabaseType,
  dbPath: string,
  migrationsFolder: string,
): Promise<DatabaseType> {
  const snapshot = `${dbPath}.snapshot-${Date.now()}`;
  const hadDatabase = await fse.pathExists(dbPath);
  if (hadDatabase) await fse.copy(dbPath, snapshot);
  try {
    await applySqlMigrations(db, migrationsFolder);
    if (hadDatabase) await fse.remove(snapshot);
    return db;
  } catch (error) {
    log.error("Database migration failed.", error);
    if (hadDatabase)
      log.error(`The database before the migration was kept at ${snapshot}.`);
    throw error;
  }
}
