import { HlsJsVideo } from "@videojs/react/media/hlsjs-video";
import { Video, VideoPlayer, VideoSkin } from "@videojs/react/video";
import "@videojs/react/video/skin.css";
import { type CSSProperties, useRef } from "react";
import { cn } from "@/lib/utils";
import { useVideoSource } from "./use-video-source";
import type { VideoSourceResolver } from "./video-source";

/** The skin's look, matched to the app's theme. */
const skinStyle = {
  "--media-accent-color": "var(--primary)",
  "--media-accent-text-color": "var(--primary-foreground)",
  "--media-border-radius": "var(--radius-lg, 0.5rem)",
  "--media-object-fit": "contain",
  "--media-object-position": "center",
  "--media-font-family": "inherit",
} as CSSProperties;

/** A video stored as an embed, with fast seeking, quality choice and
 * timeline previews once the server has made its streaming copy. */
export function EmbedVideo({
  embedId,
  resolve,
  className,
}: {
  embedId: string;
  /** Must keep its identity across renders. */
  resolve: VideoSourceResolver;
  className?: string;
}) {
  const started = useRef(false);
  const source = useVideoSource(embedId, started, resolve);
  const onPlay = () => {
    started.current = true;
  };
  if (!source) return null;

  return (
    <VideoPlayer poster={source.stream?.poster}>
      <VideoSkin
        className={cn("w-full border border-border", className)}
        style={skinStyle}
      >
        {source.stream ? (
          // several qualities, chosen to fit the connection, with
          // previews on the timeline
          <HlsJsVideo
            key="stream"
            src={source.stream.src}
            crossOrigin="anonymous"
            playsInline
            preload="metadata"
            onPlay={onPlay}
          >
            <track
              kind="metadata"
              label="thumbnails"
              src={source.stream.storyboard}
              default
            />
          </HlsJsVideo>
        ) : (
          <Video
            key="file"
            src={source.file}
            crossOrigin="anonymous"
            playsInline
            preload="metadata"
            onPlay={onPlay}
          />
        )}
      </VideoSkin>
    </VideoPlayer>
  );
}
