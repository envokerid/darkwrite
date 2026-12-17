import { VIDEO_STREAM_FILES } from "@darkwrite/common";
import { DarkwriteAPIClient } from "@/api/api-client";

/** Where a video embed plays from. */
export interface VideoSource {
  /** The original file, which plays at once. */
  file: string;
  /** The streaming copy, with qualities and timeline previews, once the
   * server has made it. */
  stream: { src: string; storyboard: string; poster: string } | null;
  /** The streaming copy is being made; ask again later. */
  pending: boolean;
}

export type VideoSourceResolver = (embedId: string) => Promise<VideoSource>;

/** Plays the server's streaming copy once it is made, and the original
 * file until then. */
export async function resolveServerVideoSource(
  embedId: string,
): Promise<VideoSource> {
  const { server } = DarkwriteAPIClient;
  const file = server.embedUrl(embedId);
  const result = await DarkwriteAPIClient.video.getStream(embedId);
  if (result.isErr()) return { file, stream: null, pending: false };
  const { status } = result.value;
  if (status !== "ready")
    return { file, stream: null, pending: status === "processing" };
  return {
    file,
    pending: false,
    stream: {
      src: server.videoStreamUrl(embedId, VIDEO_STREAM_FILES.master),
      storyboard: server.videoStreamUrl(embedId, VIDEO_STREAM_FILES.storyboard),
      poster: server.videoStreamUrl(embedId, VIDEO_STREAM_FILES.poster),
    },
  };
}
