import type { FileLinkMetadata, IServerFileLinkAPI } from "@darkwrite/common";
import mime from "mime";
import type { IEventHub } from "@/events/event-hub";
import type { IFileLinkService } from "./file-link.service";

const metadataOf = (link: { id: string; filePath: string }) =>
  ({
    id: link.id,
    filePath: link.filePath,
    mimeType: mime.getType(link.filePath) ?? undefined,
  }) satisfies FileLinkMetadata;

/** File link records. The server never touches the files: they live on
 * the computer each link was made on. */
export function FileLinkAPI(
  fileLinkService: IFileLinkService,
  events: IEventHub,
): IServerFileLinkAPI {
  return {
    create: (filePath: string) =>
      fileLinkService
        .createFileLink(filePath)
        .map(metadataOf)
        // the app that made it updates its list from this event too
        .andTee((link) =>
          events.publish({ type: "fileLinks.upserted", links: [link] }),
        ),
    getById: (id: string) =>
      fileLinkService.getFileLinkById(id).map(metadataOf),
    getAll: () =>
      fileLinkService.getAll().map((links) => links.map(metadataOf)),
  };
}
