import type { IDesktopFileLinkAPI, IFileLinkAPI } from "@darkwrite/common";
import { okAsync } from "neverthrow";
import notify from "@/features/notifications/notify";
import type { IServerClient } from "./server-client";

/** File links as the app uses them: the records come from the server, and
 * picking and opening files happens on this device. */
export function FileLinkAdapter(
  server: IServerClient,
  device: IDesktopFileLinkAPI,
): IFileLinkAPI {
  const links = server.api.fileLink;
  return {
    pickAndCreate: () =>
      device
        .pickFile()
        .andThen((filePath) =>
          filePath === null ? okAsync(null) : links.create(filePath),
        ),
    createFromPath: (filePath) => links.create(filePath),
    getById: (id) => links.getById(id),
    getAll: () => links.getAll(),
    openById: (id) =>
      links
        .getById(id)
        .andThen((link) => device.open(link.filePath))
        .orTee((error) => notify.error(error.message))
        .orElse(() => okAsync()),
  };
}
