import type { ChatDataParts, ChatPlanEntry } from "@darkwrite/common";
import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  ListChecksIcon,
  ListTodoIcon,
  RouteIcon,
} from "lucide-react";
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
import { ChatMarkdown } from "./chat-markdown";

function TodoLine({
  entry,
  streaming,
}: {
  entry: ChatPlanEntry;
  streaming: boolean;
}) {
  return (
    <TraceLine
      status={
        streaming && entry.status === "in_progress" ? "running" : undefined
      }
    >
      <TraceIcon>
        {entry.status === "completed" ? (
          <CircleCheckIcon />
        ) : entry.status === "in_progress" ? (
          <CircleDotIcon />
        ) : (
          <CircleIcon />
        )}
      </TraceIcon>
      <TraceTitle>{entry.content}</TraceTitle>
    </TraceLine>
  );
}

/** The agent's todo list as the AI Elements Queue: what is left, and what
 * is done. */
function TodoQueue({
  entries,
  streaming,
}: {
  entries: ChatPlanEntry[];
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const pending = entries.filter((entry) => entry.status !== "completed");
  const completed = entries.filter((entry) => entry.status === "completed");
  const group = (
    items: ChatPlanEntry[],
    icon: React.ReactNode,
    title: string,
    open: boolean,
  ) =>
    items.length > 0 && (
      <TraceCollapsible defaultOpen={open}>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>{icon}</TraceIcon>
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {items.map((entry, index) => (
              <TodoLine
                // Plans are replaced whole; position is the identity.
                key={`${index}-${entry.content}`}
                entry={entry}
                streaming={streaming}
              />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    );
  return (
    <Trace>
      {group(
        pending,
        <ListTodoIcon />,
        t("chat.plan.todo", { count: pending.length }),
        true,
      )}
      {group(
        completed,
        <ListChecksIcon />,
        t("chat.plan.completed", { count: completed.length }),
        pending.length === 0,
      )}
    </Trace>
  );
}

/** A plan the agent wrote out before it works, as the AI Elements Plan. */
function MarkdownPlan({ markdown }: { markdown: string }) {
  const { t } = useTranslation();
  return (
    <Trace>
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <RouteIcon />
            </TraceIcon>
            <TraceTitle>{t("chat.plan.proposed")}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="rounded-xl border bg-muted/30 px-4 py-3">
            <ChatMarkdown>{markdown}</ChatMarkdown>
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

export function ChatPlan({
  data,
  streaming,
}: {
  data: ChatDataParts["plan"];
  streaming: boolean;
}) {
  if (data.markdown) return <MarkdownPlan markdown={data.markdown} />;
  return <TodoQueue entries={data.entries} streaming={streaming} />;
}
