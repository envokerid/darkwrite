import { DarkwriteAPIClient } from "@/api/api-client";
import { downloadFromServer } from "@/api/server/server-client";

/** Downloads a backup of everything on the server. */
export default function useBackup() {
  const startBackup = () =>
    downloadFromServer(DarkwriteAPIClient.server.backupUrl());

  return { startBackup };
}
