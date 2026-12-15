import { randomUUID } from "node:crypto";
import { okAsync, ResultAsync } from "neverthrow";
import type { DatabaseType } from "@/db";
import type { NewEmbedRow } from "@/db/schema";
import { resolveTx, transactional } from "@/db/transactional";
import { EmbedDAO } from "@/embed/embed.dao";
import type { IBlobStore } from "@/lib/blob-store";
import log from "@/lib/log";
import { WorkspaceDAO } from "@/workspace/workspace.dao";

export function EmbedService(db: DatabaseType, blobStore: IBlobStore) {
  const embedDao = EmbedDAO(() => resolveTx(db));
  const workspaceDao = WorkspaceDAO(() => resolveTx(db));

  const findFirstDuplicate = (fileSize: number, contents: Buffer) =>
    embedDao.findAllByFileSize(fileSize).andThen((candidates) => {
      if (candidates.length === 0) return okAsync(null);
      return ResultAsync.fromSafePromise(
        (async () => {
          for (const embed of candidates) {
            const buf = await blobStore.get(embed.id);
            if (buf.isOk()) {
              if (Buffer.compare(buf.value, contents) === 0) return embed;
            } else
              log.warn(
                `Embed service duplicate check - Could not find the blob for embed:${embed.id}`,
              );
          }
          return null;
        })(),
      );
    });

  const createFromArrayBuffer = (
    buffer: ArrayBuffer,
    fileType: string,
    workspaceId: string,
  ) => {
    const buf = Buffer.from(new Uint8Array(buffer));
    return transactional(
      () =>
        workspaceDao
          .findById(workspaceId)
          .map(() => {
            const id = randomUUID();
            return {
              id,
              fileType: fileType.replace(".", ""),
              fileSize: buffer.byteLength,
              workspaceId: workspaceId,
              uploadedAt: new Date(),
              displayName: Date.now().toString(),
              fileName: `${id}`,
            } satisfies NewEmbedRow;
          })
          .andThen((e) =>
            findFirstDuplicate(e.fileSize, buf).map((duplicate) => ({
              e,
              duplicate,
            })),
          )
          .andThen(({ e, duplicate }) =>
            duplicate
              ? okAsync(duplicate)
              : embedDao
                  .create(e)
                  .andThen((e) => blobStore.put(e.id, buf).map(() => e)),
          ),
      db,
    );
  };

  const getEmbedById = (id: string) => embedDao.findById(id);

  /** The embed's record together with its bytes. */
  const getEmbedFile = (id: string) =>
    embedDao
      .findById(id)
      .andThen((embed) =>
        blobStore.get(id).map((buffer) => ({ embed, buffer })),
      );

  return {
    createFromArrayBuffer,
    getEmbedFile,
    getEmbedById,
  };
}

export type IEmbedService = ReturnType<typeof EmbedService>;
