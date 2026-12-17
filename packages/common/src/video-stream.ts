import type { ApiResult } from "./contract";

/** Where a video embed's streaming copy stands. The server makes one in the
 * background: several qualities as HLS, timeline previews and a poster.
 * Until it is `ready`, apps play the original file. `unavailable` means the
 * server cannot make one, as when ffmpeg is missing. */
export type VideoStreamStatus =
  | "ready"
  | "processing"
  | "failed"
  | "unavailable";

/** Files of a ready stream, under `ServerHttpPath.VIDEO_STREAM/<embed id>/`. */
export const VIDEO_STREAM_FILES = {
  master: "master.m3u8",
  storyboard: "storyboard.vtt",
  poster: "poster.jpg",
} as const;

export interface IVideoAPI {
  /** Starts making the stream when there is none yet. */
  getStream: (embedId: string) => ApiResult<{ status: VideoStreamStatus }>;
}
