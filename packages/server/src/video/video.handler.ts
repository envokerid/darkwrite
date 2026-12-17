import type { IVideoAPI } from "@darkwrite/common";
import type { IVideoStreamService } from "./video-stream.service";

export function VideoAPI(streams: IVideoStreamService): IVideoAPI {
  return {
    getStream: (embedId: string) =>
      streams.status(embedId).map((status) => ({ status })),
  };
}
