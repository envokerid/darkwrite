import type { SourceUrlUIPart } from "ai";
import { ArrowUpRightIcon, GlobeIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ai-elements/button";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ai-elements/hover-card";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ai-elements/trace";

export interface ChatCitationSource {
  url: string;
  title?: string;
  /** The passage the text relies on, when known. */
  excerpt?: string;
}

export function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The AI Elements Inline Citation: a chip after a cited link that shows
 * the page on hover. */
export function ChatCitation({ source }: { source: ChatCitationSource }) {
  const { t } = useTranslation();
  const host = hostnameOf(source.url);
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={
          <Button
            variant="secondary"
            size="xs"
            className="h-5 rounded-full px-2 align-baseline text-[0.7rem]"
          />
        }
      >
        {host}
      </HoverCardTrigger>
      <HoverCardContent className="flex w-72 flex-col gap-1 text-sm">
        <div className="font-medium">{source.title ?? host}</div>
        {source.excerpt && source.excerpt !== source.title && (
          <p className="line-clamp-4 text-muted-foreground">{source.excerpt}</p>
        )}
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer noopener"
          className="truncate text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          {source.url}
          <span className="sr-only"> {t("chat.sources.newTab")}</span>
        </a>
      </HoverCardContent>
    </HoverCard>
  );
}

/** The pages the agent read for an answer. The AI Elements Sources
 * pattern. */
export function ChatSources({ sources }: { sources: SourceUrlUIPart[] }) {
  const { t } = useTranslation();
  if (sources.length === 0) return null;
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <GlobeIcon />
            </TraceIcon>
            <TraceTitle>
              {t("chat.sources.used", { count: sources.length })}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {sources.map((source) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                <TraceLine>
                  <TraceTitle>
                    {source.title ?? hostnameOf(source.url)}
                    <span className="sr-only"> {t("chat.sources.newTab")}</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
