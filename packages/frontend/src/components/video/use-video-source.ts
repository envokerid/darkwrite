import { type RefObject, useEffect, useState } from "react";
import type { VideoSource, VideoSourceResolver } from "./video-source";

/** How often to ask whether the streaming copy is ready. */
const POLL_MS = 5000;

/** Where a video plays from. While the server makes the streaming copy,
 * this asks again now and then and switches to it, unless the video has
 * already started: switching would restart it. `resolve` must keep its
 * identity across renders. */
export function useVideoSource(
  embedId: string,
  started: RefObject<boolean>,
  resolve: VideoSourceResolver,
): VideoSource | null {
  const [source, setSource] = useState<VideoSource | null>(null);

  useEffect(() => {
    if (!embedId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      const next = await resolve(embedId);
      if (cancelled || (started.current && next.stream)) return;
      setSource((current) =>
        current?.stream === null && !next.stream && current.file === next.file
          ? current
          : next,
      );
      if (next.pending) timer = setTimeout(load, POLL_MS);
    };
    load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [embedId, resolve, started]);

  return source;
}
