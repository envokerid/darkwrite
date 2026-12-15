import type { IServerEmbedAPI } from "@darkwrite/common";
import mime from "mime";
import { okAsync, ResultAsync } from "neverthrow";
import type { IEmbedService } from "./embed.service";
import { embedToDto } from "./embed-mapper";

/** The MIME type to serve an embed with. Embeds store an extension, or for
 * older ones a MIME type, in `fileType`. */
export const contentTypeOf = (fileType: string) =>
  mime.getType(fileType) ?? "application/octet-stream";

export function EmbedAPI(embedService: IEmbedService): IServerEmbedAPI {
  const getById = (id: string) =>
    embedService
      .getEmbedById(id)
      .map(embedToDto)
      .map((embed) => ({ embed }));

  /** Encodes each embed as a data URL. Missing embeds are left out. */
  const getEncoded = (ids: string[]) =>
    ResultAsync.combine(
      ids.map((id) =>
        embedService
          .getEmbedFile(id)
          .map(({ embed, buffer }) => [
            [
              id,
              `data:${contentTypeOf(embed.fileType)};base64,${buffer.toString("base64")}`,
            ] as const,
          ])
          .orElse(() => okAsync([] as (readonly [string, string])[])),
      ),
    ).map((entries) => Object.fromEntries(entries.flat()));

  return { getById, getEncoded };
}
