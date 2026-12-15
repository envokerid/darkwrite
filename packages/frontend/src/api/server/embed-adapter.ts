import type { CreateEmbedDTO, IEmbedAPI } from "@darkwrite/common";
import { okAsync } from "neverthrow";
import { downloadFromServer, type IServerClient } from "./server-client";

/** Embeds live on the server: files are uploaded there and downloaded
 * straight from it. */
export function EmbedAdapter(server: IServerClient): IEmbedAPI {
  return {
    create: ({ file, fileType, workspaceId }: CreateEmbedDTO) =>
      server.uploadEmbed(file, fileType, workspaceId),
    getById: (id) => server.api.embed.getById(id),
    getEncoded: (ids) => server.api.embed.getEncoded(ids),
    download: (id) => {
      downloadFromServer(server.embedDownloadUrl(id));
      return okAsync();
    },
  };
}
