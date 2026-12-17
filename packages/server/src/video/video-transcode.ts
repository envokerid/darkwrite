import { spawn } from "node:child_process";
import {
  buildDwError,
  type DwResultAsync,
  dwErrAsync,
  parseJson,
  validateSchema,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";
import { z } from "zod";

/** What the streaming copy needs to know about a video. Width and height
 * are as shown, after the rotation phones record. */
export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface Rendition {
  /** Height of a landscape video, width of a portrait one. */
  size: number;
  kbps: number;
}

/** The qualities offered, up to the source's own. 1080p is the top: larger
 * ones take the server too long to encode. */
const LADDER: Rendition[] = [
  { size: 360, kbps: 800 },
  { size: 540, kbps: 1400 },
  { size: 720, kbps: 2800 },
  { size: 1080, kbps: 5000 },
];

/** Seconds between keyframes. Seeking lands on one, so this sets how
 * closely a skip lands without decoding from further back. */
const KEYFRAME_SECONDS = 2;
const SEGMENT_SECONDS = 4;
/** Previews on the timeline, at most this many per video. */
const MAX_THUMBNAILS = 200;
const THUMBNAIL_WIDTH = 160;
const STORYBOARD_COLUMNS = 10;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs a program with arguments (no shell) and gives back its output. */
export const runTool = (
  command: string,
  args: string[],
  cwd?: string,
): DwResultAsync<string> =>
  ResultAsync.fromPromise(
    new Promise<string>((resolve, reject) => {
      const child = spawn(command, args, {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => {
        out += d;
      });
      child.stderr.on("data", (d) => {
        // the end of ffmpeg's log says what went wrong
        err = (err + d).slice(-2000);
      });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0
          ? resolve(out)
          : reject(new Error(err.trim() || `exited with ${code}`)),
      );
    }),
    (e) => buildDwError(`${command} failed.`, errorText(e)),
  );

const ProbeSchema = z.object({
  format: z.looseObject({ duration: z.string().optional() }),
  streams: z.array(
    z.looseObject({
      codec_type: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
      side_data_list: z
        .array(z.looseObject({ rotation: z.number().optional() }))
        .optional(),
    }),
  ),
});

export const probeVideo = (
  ffprobe: string,
  input: string,
): DwResultAsync<VideoInfo> =>
  runTool(ffprobe, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_streams",
    "-show_format",
    input,
  ])
    .andThen((out) =>
      parseJson(out)
        .mapErr(() => buildDwError("ffprobe gave no JSON."))
        .andThen(validateSchema(ProbeSchema)),
    )
    .andThen((probe) => {
      const video = probe.streams.find((s) => s.codec_type === "video");
      const duration = Number(probe.format.duration);
      if (!video?.width || !video.height || !(duration > 0))
        return dwErrAsync<VideoInfo>("The file has no playable video.");
      const rotation = video.side_data_list?.find(
        (d) => d.rotation !== undefined,
      )?.rotation;
      const turned = Math.abs(rotation ?? 0) % 180 === 90;
      return okAsync<VideoInfo>({
        duration,
        width: turned ? video.height : video.width,
        height: turned ? video.width : video.height,
        hasAudio: probe.streams.some((s) => s.codec_type === "audio"),
      });
    });

export function planRenditions(info: VideoInfo): Rendition[] {
  const short = Math.min(info.width, info.height);
  const fit = LADDER.filter((r) => r.size <= short);
  return fit.length > 0 ? fit : [{ size: even(short), kbps: 500 }];
}

/** ffmpeg arguments that encode every rendition in one pass into fMP4 HLS:
 * `master.m3u8`, and `v<n>/index.m3u8` with its segments. */
export function hlsArgs(input: string, info: VideoInfo): string[] {
  const renditions = planRenditions(info);
  const portrait = info.height > info.width;
  const scale = (size: number) =>
    portrait ? `scale=${size}:-2` : `scale=-2:${size}`;
  const filter = [
    `[0:v]split=${renditions.length}${renditions.map((_, i) => `[s${i}]`).join("")}`,
    ...renditions.map((r, i) => `[s${i}]${scale(r.size)}[o${i}]`),
  ].join(";");

  const video = renditions.flatMap((r, i) => [
    "-map",
    `[o${i}]`,
    `-c:v:${i}`,
    "libx264",
    `-b:v:${i}`,
    `${r.kbps}k`,
    `-maxrate:v:${i}`,
    `${Math.round(r.kbps * 1.07)}k`,
    `-bufsize:v:${i}`,
    `${Math.round(r.kbps * 1.5)}k`,
  ]);
  const audio = info.hasAudio
    ? [
        ...renditions.flatMap(() => ["-map", "0:a:0"]),
        ...["-c:a", "aac", "-b:a", "128k", "-ac", "2"],
      ]
    : [];
  const streams = renditions
    .map((_, i) => (info.hasAudio ? `v:${i},a:${i}` : `v:${i}`))
    .join(" ");

  return [
    "-y",
    "-i",
    input,
    "-filter_complex",
    filter,
    ...video,
    ...["-preset", "veryfast", "-pix_fmt", "yuv420p"],
    ...["-force_key_frames", `expr:gte(t,n_forced*${KEYFRAME_SECONDS})`],
    ...["-sc_threshold", "0"],
    ...audio,
    ...["-f", "hls", "-hls_time", String(SEGMENT_SECONDS)],
    ...["-hls_playlist_type", "vod", "-hls_segment_type", "fmp4"],
    ...["-hls_flags", "independent_segments"],
    ...["-hls_fmp4_init_filename", "init.mp4"],
    ...["-hls_segment_filename", "v%v/seg%d.m4s"],
    ...["-master_pl_name", "master.m3u8"],
    ...["-var_stream_map", streams],
    "v%v/index.m3u8",
  ];
}

const vttTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
};

/** Timeline previews: one image tiled with frames, and a WebVTT track that
 * says which tile shows which stretch of time. */
export function storyboard(input: string, info: VideoInfo) {
  const interval = Math.max(1, Math.ceil(info.duration / MAX_THUMBNAILS));
  const count = Math.max(1, Math.ceil(info.duration / interval));
  const width = THUMBNAIL_WIDTH;
  const height = even((THUMBNAIL_WIDTH * info.height) / info.width);
  const columns = Math.min(STORYBOARD_COLUMNS, count);
  const rows = Math.ceil(count / columns);

  const args = [
    "-y",
    "-i",
    input,
    "-vf",
    `fps=1/${interval},scale=${width}:${height},tile=${columns}x${rows}`,
    ...["-frames:v", "1", "-q:v", "5", "storyboard.jpg"],
  ];
  const cues = Array.from({ length: count }, (_, i) => {
    const x = (i % columns) * width;
    const y = Math.floor(i / columns) * height;
    const end = Math.min((i + 1) * interval, info.duration);
    return `${vttTime(i * interval)} --> ${vttTime(end)}\nstoryboard.jpg#xywh=${x},${y},${width},${height}`;
  });
  return { args, vtt: `WEBVTT\n\n${cues.join("\n\n")}\n` };
}

export function posterArgs(input: string, info: VideoInfo): string[] {
  return [
    ...["-y", "-ss", String(Math.min(1, info.duration / 2)), "-i", input],
    ...["-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3"],
    "poster.jpg",
  ];
}

const addQuery = (uri: string, query: string) =>
  /^[a-z]+:/i.test(uri)
    ? uri
    : `${uri}${uri.includes("?") ? "&" : "?"}${query}`;

/** Adds the access token to every address in a playlist or storyboard, so
 * players that cannot send headers (Safari's own HLS, `<img>`) still get
 * the segments and previews. */
export function withToken(text: string, file: string, token: string) {
  const query = `token=${encodeURIComponent(token)}`;
  if (file.endsWith(".m3u8"))
    return text
      .split("\n")
      .map((line) => {
        if (line.startsWith("#"))
          return line.replace(
            /URI="([^"]+)"/g,
            (_, uri: string) => `URI="${addQuery(uri, query)}"`,
          );
        return line.trim() ? addQuery(line.trim(), query) : line;
      })
      .join("\n");
  if (file.endsWith(".vtt"))
    return text.replace(
      /^([^\s#]+\.jpg)#/gm,
      (_, image: string) => `${addQuery(image, query)}#`,
    );
  return text;
}
