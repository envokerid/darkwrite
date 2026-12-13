import { FileCodeIcon, LayersIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ai-elements/trace";

type Frame = {
  line: string;
  name?: string;
  file?: string;
  lineNumber?: string;
  internal: boolean;
};

const JS_FRAME = /^at (?:(.+?) \()?(.+?):(\d+):\d+\)?$/;
const PY_FRAME = /^File "(.+)", line (\d+)(?:, in (.+))?$/;

function frameOf(line: string): Frame | null {
  const js = JS_FRAME.exec(line);
  if (js)
    return {
      line,
      name: js[1],
      file: js[2],
      lineNumber: js[3],
      internal: /node_modules|node:|internal\//.test(line),
    };
  const py = PY_FRAME.exec(line);
  if (py)
    return {
      line,
      name: py[3],
      file: py[1],
      lineNumber: py[2],
      internal: /site-packages|lib\/python/.test(line),
    };
  return null;
}

/** An error with its stack laid out: the message, the frames in the
 * person's code, and library frames folded away. The AI Elements Stack Trace
 * pattern. Shows nothing extra when the text has no frames. */
export function ChatStackTrace({ text }: { text: string }) {
  const { t } = useTranslation();
  const lines = text.split("\n").map((line) => line.trim());
  const frames = lines.map(frameOf).filter((f): f is Frame => f !== null);
  const message =
    lines.filter((line) => line && !frameOf(line)).at(-1) ?? lines[0];
  const appFrames = frames.filter((f) => !f.internal);
  const internalFrames = frames.filter((f) => f.internal);

  return (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-xs break-words text-destructive">
        {message}
      </p>
      <Trace>
        {appFrames.map((frame, index) => (
          <TraceLine
            // Frames repeat in recursive stacks.
            key={`${index}-${frame.line}`}
          >
            <TraceIcon>
              <FileCodeIcon />
            </TraceIcon>
            <TraceTitle className="font-mono text-xs">
              {frame.name
                ? t("chat.stack.frame", {
                    name: frame.name,
                    file: `${frame.file}:${frame.lineNumber}`,
                  })
                : `${frame.file}:${frame.lineNumber}`}
            </TraceTitle>
          </TraceLine>
        ))}
        {internalFrames.length > 0 && (
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <LayersIcon />
                </TraceIcon>
                <TraceTitle>
                  {t("chat.stack.libraryFrames", {
                    count: internalFrames.length,
                  })}
                </TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <ol className="flex flex-col gap-1 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
                {internalFrames.map((frame, index) => (
                  <li
                    key={`${index}-${frame.line}`}
                    className="whitespace-nowrap"
                  >
                    {frame.line}
                  </li>
                ))}
              </ol>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}
      </Trace>
    </div>
  );
}
