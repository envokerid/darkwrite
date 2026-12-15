import { join, resolve } from "node:path";
import { type DwResult, dwErr } from "@darkwrite/common";
import { ok } from "neverthrow";

export interface ServerConfig {
  port: number;
  host: string;
  /** Holds the database, note documents and embeds, in the same layout as
   * the desktop app's `darkwrite-data` folder. */
  dataDir: string;
  /** The access token every client must send. */
  token: string;
  /** Folder of the built web app to serve, or null to serve none. */
  webDir: string | null;
  /** Folder of the Drizzle SQL migrations. Defaults to the desktop app's
   * folder in the source tree; the Docker image sets its own copy. */
  migrationsDir: string;
}

const MIN_TOKEN_LENGTH = 16;

/** Reads the server's settings from the environment. */
export function readConfig(env = process.env): DwResult<ServerConfig> {
  const token = env.DARKWRITE_TOKEN?.trim() ?? "";
  if (token.length < MIN_TOKEN_LENGTH)
    return dwErr(
      "DARKWRITE_TOKEN is missing or too short.",
      `Set it to a random secret of at least ${MIN_TOKEN_LENGTH} characters, for example with \`openssl rand -hex 32\`.`,
    );

  const port = Number(env.PORT ?? 8787);
  if (!Number.isInteger(port) || port <= 0 || port > 65535)
    return dwErr(`PORT "${env.PORT}" is not a valid port.`);

  return ok({
    port,
    host: env.HOST ?? "0.0.0.0",
    dataDir: resolve(env.DARKWRITE_DATA_DIR ?? "./data"),
    token,
    webDir: env.DARKWRITE_WEB_DIR ? resolve(env.DARKWRITE_WEB_DIR) : null,
    migrationsDir: resolve(
      env.DARKWRITE_MIGRATIONS_DIR ??
        join(import.meta.dirname, "../../app-desktop/drizzle"),
    ),
  });
}
