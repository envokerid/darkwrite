import { mergeAttributes, Node } from "@tiptap/core";
import {
  NodeViewWrapper,
  type ReactNodeViewProps,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { use, useMemo } from "react";
import { EmbedVideo } from "@/components/video/embed-video";
import { DarkwriteEditorContext } from "../../context";
import { Block } from "../../types";

function DarkwriteVideoView(props: ReactNodeViewProps) {
  const embedId: unknown = props.node.attrs.embedId;
  const { videoSourceResolver, embedSourceResolver } = use(
    DarkwriteEditorContext,
  );
  // without a server, the original file plays
  const resolve = useMemo(
    () =>
      videoSourceResolver ??
      (async (id: string) => ({
        file: await embedSourceResolver(id),
        stream: null,
        pending: false,
      })),
    [videoSourceResolver, embedSourceResolver],
  );

  return (
    <NodeViewWrapper className="not-prose my-2" data-drag-handle>
      {typeof embedId === "string" && embedId && (
        <EmbedVideo
          embedId={embedId}
          resolve={resolve}
          className="max-h-[75vh]"
        />
      )}
    </NodeViewWrapper>
  );
}

/** A video stored as an embed, such as one an agent made. */
export const VideoExtension = Node.create({
  name: Block.Video,
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      embedId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-embed-id"),
        renderHTML: (attributes) => ({
          "data-embed-id": attributes.embedId,
        }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="darkwrite-video"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "darkwrite-video" }),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DarkwriteVideoView, {
      // the player handles its own keys, clicks and gestures; the editor
      // only keeps dragging the block
      stopEvent: ({ event }) => !event.type.startsWith("drag"),
    });
  },
});
