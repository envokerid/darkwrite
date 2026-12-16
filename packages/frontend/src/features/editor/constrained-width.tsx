import type React from "react";
import { useEffect } from "react";
import { useEditorStore } from "@/context/editor-store";
import { useCenteredLayout } from "@/features/layout/hooks/use-centered-layout";
import { useIsCompact } from "@/features/layout/hooks/use-is-compact";
import { cn } from "@/lib/utils";

const PADDING_PX = 64;
/** Phones can't spare the desktop gutter; the page has its own padding. */
const COMPACT_PADDING_PX = 16;

export default function ConstrainedWidth(
  props: {
    fill?: boolean;
    noConstrain?: boolean;
  } & React.ComponentProps<"div">,
) {
  const { className, fill, ...rest } = props;
  const width = useCenteredLayout(fill ? 0 : 960);
  const padding = useIsCompact() ? COMPACT_PADDING_PX : PADDING_PX;
  useEffect(() => {
    useEditorStore.setState({ width });
  }, [width]);
  return (
    <div
      {...rest}
      className={cn("", className)}
      style={
        props.noConstrain
          ? {}
          : ({
              width: `${width}px`,
              maxWidth: `${width - 2 * padding}px`,
              "--editor-max-width": `${width - 2 * padding}px`,
            } as React.CSSProperties)
      }
    >
      {props.children}
    </div>
  );
}
