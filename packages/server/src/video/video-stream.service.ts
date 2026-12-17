import { randomUUID } from "node:crypto";
import { readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  buildDwError,
  type DwResultAsync,
  dwErrAsync,
  VIDEO_STREAM_FILES,
  type VideoStreamStatus,
} from "@darkwrite/common";
import mime from "mime";
import { okAsync, ResultAsync } from "neverthrow";
import type { IEmbedService } from "@/embed/embed.service";
import {
  ensureDir,
  fsResult,
  pathExists,
  readBinaryFile,
  writeBinaryFile,
  writeFileUtf8,
} from "@/lib/fs";
import log from "@/lib/log";
import { SerialQueue } from "@/lib/serial-queue";
import {
  hlsArgs,
  posterArgs,
  probeVideo,
  runTool,
  storyboard,
} from "./video-transcode";

/** Embed ids and stream file names are used in paths, so only plain names
 * get through. */
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;
const SAFE_PART = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
const TEMP_MARK = ".tmp-";

const STREAM_TYPES: Record<string, string> = {
  m3u8: "application/vnd.apple.mpegurl",
  m4s: "video/iso.segment",
  mp4: "video/mp4",
  vtt: "text/vtt",
  jpg: "image/jpeg",
};

/** Makes and serves the streaming copies of video embeds: H.264 HLS in up
 * to four qualities, timeline previews and a poster, made with ffmpeg. One
 * video is encoded at a time; the rest wait their turn. */
export function VideoStreamService(deps: {
  dir: string;
  embeds: Pick<IEmbedService, "getEmbedById" | "getEmbedFile">;
  ffmpeg?: string;
  ffprobe?: string;
}) {
  const ffmpeg = deps.ffmpeg ?? "ffmpeg";
  const ffprobe = deps.ffprobe ?? "ffprobe";
  const queue = SerialQueue();
  const processing = new Set<string>();
  /** Failures are kept until the server restarts, then tried again. */
  const failures = new Map<string, string>();
  let tools: Promise<boolean> | null = null;

  const toolsAvailable = () => {
    tools ??= runTool(ffmpeg, ["-version"])
      .andThen(() => runTool(ffprobe, ["-version"]))
      .match(
        () => true,
        (error) => {
          log.warn("ffmpeg is missing; videos play without streaming.", error);
          return false;
        },
      );
    return ResultAsync.fromSafePromise(tools);
  };

  const streamDir = (id: string) => join(deps.dir, id);

  /** Removes copies an earlier run left half made. */
  const cleanUp = () =>
    ensureDir(deps.dir)
      .andThen(() => fsResult(readdir(deps.dir)))
      .andThen((names) =>
        ResultAsync.combine(
          names
            .filter((name) => name.includes(TEMP_MARK))
            .map((name) =>
              fsResult(rm(join(deps.dir, name), { recursive: true })),
            ),
        ),
      )
      .map(() => undefined);

  const make = (id: string): DwResultAsync<void> => {
    const work = join(deps.dir, `${id}${TEMP_MARK}${randomUUID()}`);
    return ensureDir(work)
      .andThen(() => deps.embeds.getEmbedFile(id))
      .andThen(({ embed, buffer }) => {
        const source = join(work, `source.${embed.fileType || "bin"}`);
        return writeBinaryFile(source, buffer).map(() => source);
      })
      .andThen((source) =>
        probeVideo(ffprobe, source).andThen((info) => {
          const board = storyboard(source, info);
          return runTool(ffmpeg, hlsArgs(source, info), work)
            .andThen(() => runTool(ffmpeg, board.args, work))
            .andThen(() =>
              writeFileUtf8(
                join(work, VIDEO_STREAM_FILES.storyboard),
                board.vtt,
              ),
            )
            .andThen(() => runTool(ffmpeg, posterArgs(source, info), work))
            .andThen(() => fsResult(rm(source)));
        }),
      )
      .andThen(() => fsResult(rename(work, streamDir(id))))
      .map(() => undefined)
      .orElse((error) =>
        fsResult(rm(work, { recursive: true, force: true })).andThen(() =>
          dwErrAsync<void>(error.message, error.cause),
        ),
      );
  };

  const start = (id: string) => {
    processing.add(id);
    queue(() => make(id)).match(
      () => {
        processing.delete(id);
        log.info(`Video ${id} is ready to stream.`);
      },
      (error) => {
        processing.delete(id);
        failures.set(id, error.cause ?? error.message);
        log.warn(`Could not make the stream of video ${id}:`, error);
      },
    );
  };

  /** Where the stream stands. Starts making it when there is none. */
  const status = (id: string): DwResultAsync<VideoStreamStatus> => {
    if (!SAFE_ID.test(id)) return dwErrAsync("That is not an embed id.");
    if (processing.has(id)) return okAsync("processing");
    if (failures.has(id)) return okAsync("failed");
    return pathExists(join(streamDir(id), VIDEO_STREAM_FILES.master)).andThen(
      (ready): DwResultAsync<VideoStreamStatus> => {
        if (ready) return okAsync("ready");
        return toolsAvailable().andThen((available) => {
          if (!available) return okAsync("unavailable" as const);
          return deps.embeds.getEmbedById(id).andThen((embed) => {
            if (!mime.getType(embed.fileType)?.startsWith("video/"))
              return dwErrAsync<VideoStreamStatus>("That embed is no video.");
            // checked again: another call may have started it meanwhile
            if (!processing.has(id)) start(id);
            return okAsync("processing" as const);
          });
        });
      },
    );
  };

  /** A file of a ready stream, by its path inside the stream's folder. */
  const file = (id: string, path: string) => {
    const parts = path.split("/");
    if (!SAFE_ID.test(id) || !parts.every((p) => SAFE_PART.test(p)))
      return dwErrAsync<{ buffer: Buffer; contentType: string }>(
        "No such file.",
      );
    const extension = path.slice(path.lastIndexOf(".") + 1);
    const contentType = STREAM_TYPES[extension];
    if (!contentType)
      return dwErrAsync<{ buffer: Buffer; contentType: string }>(
        "No such file.",
      );
    return readBinaryFile(join(streamDir(id), ...parts))
      .map((buffer) => ({ buffer, contentType }))
      .mapErr(() => buildDwError("No such file."));
  };

  return { cleanUp, status, file };
}

export type IVideoStreamService = ReturnType<typeof VideoStreamService>;
