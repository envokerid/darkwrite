import type {
  ChatQuestionData,
  ChatReasoningMetadata,
  ChatTestCase,
  ChatTestResultsData,
} from "@darkwrite/common";
import type { ReasoningUIPart } from "ai";
import type { TFunction } from "i18next";
import {
  BotIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  FileCodeIcon,
  FileTextIcon,
  FlaskConicalIcon,
  GlobeIcon,
  LoaderCircleIcon,
  MessageCircleQuestionIcon,
  PencilIcon,
  SearchIcon,
  TerminalIcon,
  TrashIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ai-elements/button";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ai-elements/code-block";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ai-elements/sheet";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ai-elements/trace";
import { changedHunks, lineDiff } from "../lib/line-diff";
import type { ChatStep, ChatStepTool } from "../lib/message-blocks";
import {
  baseName,
  looksLikeStackTrace,
  rawInputField,
  type ToolContent,
  toolContentOf,
  toolTextOf,
} from "../lib/tool-content";
import { ChatMarkdown } from "./chat-markdown";
import { ChatStackTrace } from "./chat-stack-trace";

type Status = "running" | "error" | undefined;

/** Lines shown inline before the rest of a long output moves to a sheet. */
const INLINE_LINES = 40;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function StatusIcon({ status, icon }: { status: Status; icon?: ReactNode }) {
  if (status === "running")
    return <LoaderCircleIcon className="animate-spin" />;
  if (status === "error") return <CircleAlertIcon />;
  return icon ?? <CircleCheckIcon />;
}

/** A row that opens to show more, or a plain line when there is nothing
 * more to show. */
function Row({
  line,
  children,
  defaultOpen,
  open,
  onOpenChange,
}: {
  line: ReactNode;
  children?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  if (!children) return line;
  const trigger = <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>;
  const content = <TraceCollapsibleContent>{children}</TraceCollapsibleContent>;
  if (open !== undefined && onOpenChange)
    return (
      <TraceCollapsible open={open} onOpenChange={onOpenChange}>
        {trigger}
        {content}
      </TraceCollapsible>
    );
  return (
    <TraceCollapsible defaultOpen={defaultOpen}>
      {trigger}
      {content}
    </TraceCollapsible>
  );
}

function toolStatus(step: ChatStepTool, streaming: boolean): Status {
  const { state } = step.part;
  if (state === "output-available") return undefined;
  if (state === "output-error") return "error";
  if (state === "output-denied") return undefined;
  return streaming ? "running" : "error";
}

const formatDuration = (ms: number) =>
  ms < 1000
    ? "<1s"
    : ms < 60_000
      ? `${Math.round(ms / 1000)}s`
      : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;

function reasoningDurationOf(part: ReasoningUIPart) {
  const metadata: ChatReasoningMetadata | undefined = part.providerMetadata;
  const darkwrite = metadata?.darkwrite;
  return isRecord(darkwrite) && typeof darkwrite.durationMs === "number"
    ? darkwrite.durationMs
    : undefined;
}

// --- Reasoning -------------------------------------------------------------

/** The AI Elements Reasoning pattern: open while the agent thinks, then
 * folded into "Thought for 4s". */
function ReasoningRow({
  part,
  streaming,
}: {
  part: ReasoningUIPart;
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<boolean>();
  const running = streaming && part.state === "streaming";
  const duration = reasoningDurationOf(part);
  const line = (
    <TraceLine status={running ? "running" : undefined}>
      <TraceTitle>
        {running
          ? t("chat.reasoning.thinking")
          : duration !== undefined
            ? t("chat.reasoning.thoughtFor", {
                duration: formatDuration(duration),
              })
            : t("chat.reasoning.thought")}
      </TraceTitle>
    </TraceLine>
  );
  return (
    <Row line={line} open={open ?? running} onOpenChange={setOpen}>
      {part.text.trim() && (
        <ChatMarkdown isStreaming={running} className="text-muted-foreground">
          {part.text}
        </ChatMarkdown>
      )}
    </Row>
  );
}

// --- Tool output -----------------------------------------------------------

function DiffView({ diff }: { diff: Extract<ToolContent, { type: "diff" }> }) {
  const hunks = changedHunks(lineDiff(diff.oldText ?? "", diff.newText));
  return (
    <CodeBlock size="sm">
      <CodeBlockHeader>
        <CodeBlockTitle>
          <FileCodeIcon />
          {diff.path}
        </CodeBlockTitle>
      </CodeBlockHeader>
      <CodeBlockContent className="max-h-80">
        {hunks.flatMap((hunk, h) =>
          hunk.map((line, index) => (
            <CodeBlockLine
              // Lines repeat; their place in the hunk is their identity.
              key={`${h}-${index}`}
              variant={line.kind === "same" ? "default" : line.kind}
            >
              {line.text || " "}
            </CodeBlockLine>
          )),
        )}
      </CodeBlockContent>
    </CodeBlock>
  );
}

function OutputText({ title, text }: { title: string; text: string }) {
  const { t } = useTranslation();
  const lines = text.split("\n");
  const long = lines.length > INLINE_LINES;
  return (
    <div className="flex flex-col gap-1">
      <CodeBlock size="sm">
        <CodeBlockContent wrap className="max-h-64">
          {long ? lines.slice(0, INLINE_LINES).join("\n") : text}
        </CodeBlockContent>
      </CodeBlock>
      {long && (
        <Sheet>
          <SheetTrigger
            render={<Button variant="ghost" size="xs" className="self-start" />}
          >
            {t("chat.tool.fullOutput", { count: lines.length })}
          </SheetTrigger>
          <SheetContent
            side="right"
            className="w-[min(48rem,90vw)] sm:max-w-none"
          >
            <SheetHeader>
              <SheetTitle>{title}</SheetTitle>
              <SheetDescription>
                {t("chat.tool.lines", { count: lines.length })}
              </SheetDescription>
            </SheetHeader>
            <CodeBlock size="sm" className="mx-4 mb-4 min-h-0">
              <CodeBlockContent wrap lineNumbers className="h-full">
                {text}
              </CodeBlockContent>
            </CodeBlock>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

function ToolDetails({ step }: { step: ChatStepTool }) {
  const { part } = step;
  const title = part.title ?? part.toolName;
  const items = [
    ...toolContentOf(part.input),
    ...(part.state === "output-available" ? toolContentOf(part.output) : []),
  ];
  if (part.state === "output-error")
    return looksLikeStackTrace(part.errorText) ? (
      <ChatStackTrace text={part.errorText} />
    ) : (
      <CodeBlock size="sm" variant="destructive">
        <CodeBlockContent wrap className="max-h-64">
          {part.errorText}
        </CodeBlockContent>
      </CodeBlock>
    );
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {items.map((item, index) => {
        const key = `${item.type}-${index}`;
        if (item.type === "diff") return <DiffView key={key} diff={item} />;
        if (item.type === "image")
          return (
            <img
              key={key}
              src={`data:${item.mimeType};base64,${item.data}`}
              alt=""
              className="max-h-64 max-w-full rounded-md"
            />
          );
        return item.text.trim() ? (
          <OutputText key={key} title={title} text={item.text} />
        ) : null;
      })}
    </div>
  );
}

const KIND_ICONS: Record<string, typeof WrenchIcon> = {
  read: FileTextIcon,
  edit: PencilIcon,
  delete: TrashIcon,
  search: SearchIcon,
  execute: TerminalIcon,
  fetch: GlobeIcon,
  think: BotIcon,
};

function GenericToolRow({
  step,
  streaming,
}: {
  step: ChatStepTool;
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const { part } = step;
  const title = part.title ?? part.toolName;
  const status = toolStatus(step, streaming);
  const denied = part.state === "output-denied";
  const Icon = KIND_ICONS[step.metadata.kind ?? ""] ?? WrenchIcon;
  const details = <ToolDetails step={step} />;
  const hasDetails =
    part.state === "output-error" ||
    toolContentOf(part.input).length > 0 ||
    (part.state === "output-available" &&
      toolContentOf(part.output).length > 0);
  return (
    <Row
      defaultOpen={part.state === "output-error"}
      line={
        <TraceLine status={status}>
          <TraceIcon>
            {denied ? (
              <XIcon />
            ) : (
              <StatusIcon status={status} icon={<Icon />} />
            )}
          </TraceIcon>
          <TraceTitle>
            {denied ? t("chat.tool.denied", { title }) : title}
          </TraceTitle>
        </TraceLine>
      }
    >
      {hasDetails && details}
    </Row>
  );
}

// --- Terminal and test results -------------------------------------------

function terminalTitle(
  step: ChatStepTool,
  status: Status,
  t: TFunction<"translation">,
) {
  const command = step.metadata.command ?? step.part.title ?? "";
  if (step.part.state === "output-denied")
    return t("chat.tool.denied", { title: command });
  if (status === "running") return t("chat.terminal.running", { command });
  const code = step.metadata.exitCode;
  if (code !== undefined && code !== 0)
    return t("chat.terminal.exited", { command, code });
  if (status === "error") return t("chat.terminal.failed", { command });
  return t("chat.terminal.ran", { command });
}

/** The AI Elements Terminal pattern: the command as the title and its
 * output underneath. */
function TerminalRow({
  step,
  streaming,
}: {
  step: ChatStepTool;
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const { part } = step;
  const status = toolStatus(step, streaming);
  const exitCode = step.metadata.exitCode;
  const failed =
    status === "error" || (exitCode !== undefined && exitCode !== 0);
  const output =
    part.state === "output-error"
      ? part.errorText
      : part.state === "output-available"
        ? toolTextOf(part.output)
        : "";
  return (
    <Row
      defaultOpen={failed && part.state !== "output-denied"}
      line={
        <TraceLine status={failed ? "error" : status}>
          <TraceIcon>
            <StatusIcon
              status={failed ? "error" : status}
              icon={<TerminalIcon />}
            />
          </TraceIcon>
          <TraceTitle className="font-mono text-xs">
            {terminalTitle(step, status, t)}
          </TraceTitle>
        </TraceLine>
      }
    >
      {output.trim() &&
        (part.state === "output-error" && looksLikeStackTrace(output) ? (
          <ChatStackTrace text={output} />
        ) : (
          <OutputText title={step.metadata.command ?? ""} text={output} />
        ))}
    </Row>
  );
}

function countsOf(tests: ChatTestCase[]) {
  return {
    total: tests.length,
    failed: tests.filter((test) => test.status === "failed").length,
    skipped: tests.filter((test) => test.status === "skipped").length,
  };
}

function useFormatCounts() {
  const { t } = useTranslation();
  return (counts: { total: number; failed: number; skipped: number }) =>
    [
      t("chat.tests.total", { count: counts.total }),
      counts.failed > 0 && t("chat.tests.failed", { count: counts.failed }),
      counts.skipped > 0 && t("chat.tests.skipped", { count: counts.skipped }),
    ]
      .filter(Boolean)
      .join(", ");
}

function TestRow({ test }: { test: ChatTestCase }) {
  const { t } = useTranslation();
  if (test.status === "failed")
    return (
      <Row
        defaultOpen
        line={
          <TraceLine status="error">
            <TraceIcon>
              <XIcon />
            </TraceIcon>
            <TraceTitle>{test.name}</TraceTitle>
          </TraceLine>
        }
      >
        {test.error && (
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-64">
              {test.error}
            </CodeBlockContent>
          </CodeBlock>
        )}
      </Row>
    );
  return (
    <TraceLine>
      <TraceIcon>
        {test.status === "skipped" ? <CircleDashedIcon /> : <CheckIcon />}
      </TraceIcon>
      <TraceTitle>
        {test.status === "skipped"
          ? t("chat.tests.skippedTest", { name: test.name })
          : test.name}
      </TraceTitle>
      {test.durationMs !== undefined && (
        <TraceDescription>{test.durationMs}ms</TraceDescription>
      )}
    </TraceLine>
  );
}

/** The AI Elements Test Results pattern, for test runs the agent made in a
 * shell. Suites with failures open by themselves. */
function TestResultsRow({
  step,
  tests,
}: {
  step: ChatStepTool;
  tests: ChatTestResultsData;
}) {
  const { t } = useTranslation();
  const format = useFormatCounts();
  const summary = {
    total: tests.passed + tests.failed + tests.skipped,
    failed: tests.failed,
    skipped: tests.skipped,
  };
  const output =
    step.part.state === "output-error"
      ? step.part.errorText
      : step.part.state === "output-available"
        ? toolTextOf(step.part.output)
        : "";
  return (
    <Row
      defaultOpen={summary.failed > 0}
      line={
        <TraceLine status={summary.failed > 0 ? "error" : undefined}>
          <TraceIcon>
            <FlaskConicalIcon />
          </TraceIcon>
          <TraceTitle>
            {t("chat.tests.ran", { summary: format(summary) })}
          </TraceTitle>
          {tests.durationMs !== undefined && (
            <TraceDescription>
              {formatDuration(tests.durationMs)}
            </TraceDescription>
          )}
        </TraceLine>
      }
    >
      <Trace>
        {tests.suites.map((suite) => {
          const counts = countsOf(suite.tests);
          return (
            <Row
              key={suite.name}
              defaultOpen={counts.failed > 0}
              line={
                <TraceLine status={counts.failed > 0 ? "error" : undefined}>
                  <TraceIcon>
                    <FileCodeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    {suite.name}, {format(counts)}
                  </TraceTitle>
                </TraceLine>
              }
            >
              <Trace>
                {suite.tests.map((test, index) => (
                  <TestRow
                    // Parametrised tests share names.
                    key={`${index}-${test.name}`}
                    test={test}
                  />
                ))}
              </Trace>
            </Row>
          );
        })}
        {output.trim() && (
          <Row
            line={
              <TraceLine>
                <TraceIcon>
                  <TerminalIcon />
                </TraceIcon>
                <TraceTitle className="font-mono text-xs">
                  {step.metadata.command}
                </TraceTitle>
              </TraceLine>
            }
          >
            <OutputText title={step.metadata.command ?? ""} text={output} />
          </Row>
        )}
      </Trace>
    </Row>
  );
}

// --- Subagents and tasks --------------------------------------------------

/** The AI Elements Subagent pattern: the task the agent handed off, the
 * subagent's own steps, and its report. */
function SubagentRow({
  step,
  streaming,
}: {
  step: ChatStepTool;
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const { part } = step;
  const status = toolStatus(step, streaming);
  const title = part.title ?? part.toolName;
  const prompt = rawInputField(part.input, "prompt");
  const report =
    part.state === "output-available" ? toolTextOf(part.output) : "";
  const [open, setOpen] = useState<boolean>();
  return (
    <Row
      open={open ?? status === "running"}
      onOpenChange={setOpen}
      line={
        <TraceLine status={status}>
          <TraceIcon>
            <StatusIcon status={status} icon={<BotIcon />} />
          </TraceIcon>
          <TraceTitle>
            {status === "running"
              ? t("chat.subagent.running", { title })
              : status === "error"
                ? t("chat.subagent.failed", { title })
                : t("chat.subagent.done", { title })}
          </TraceTitle>
        </TraceLine>
      }
    >
      <div className="flex flex-col gap-2">
        {prompt && (
          <p className="line-clamp-4 text-sm whitespace-pre-wrap text-muted-foreground">
            {prompt}
          </p>
        )}
        {step.children.length > 0 && (
          <ChatStepRows steps={step.children} streaming={streaming} />
        )}
        {report.trim() && <ChatMarkdown>{report}</ChatMarkdown>}
        {part.state === "output-error" && <ToolDetails step={step} />}
      </div>
    </Row>
  );
}

/** The AI Elements Task pattern, for a run of file reads and searches. */
function ExploreRow({
  tools,
  streaming,
}: {
  tools: ChatStepTool[];
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const statuses = tools.map((tool) => toolStatus(tool, streaming));
  const status: Status = statuses.includes("running")
    ? "running"
    : statuses.includes("error")
      ? "error"
      : undefined;
  const [open, setOpen] = useState<boolean>();
  return (
    <Row
      open={open ?? status === "running"}
      onOpenChange={setOpen}
      line={
        <TraceLine status={status}>
          <TraceIcon>
            <StatusIcon status={status} icon={<SearchIcon />} />
          </TraceIcon>
          <TraceTitle>
            {status === "running"
              ? t("chat.task.exploring")
              : t("chat.task.explored", { count: tools.length })}
          </TraceTitle>
        </TraceLine>
      }
    >
      <Trace>
        {tools.map((tool, index) => {
          const toolStatusValue = statuses[index];
          const Icon = KIND_ICONS[tool.metadata.kind ?? ""] ?? WrenchIcon;
          const title = tool.part.title ?? tool.part.toolName;
          return (
            <TraceLine key={tool.key} status={toolStatusValue}>
              <TraceIcon>
                <StatusIcon status={toolStatusValue} icon={<Icon />} />
              </TraceIcon>
              <TraceTitle title={title}>
                {tool.metadata.kind === "read" ? baseName(title) : title}
              </TraceTitle>
            </TraceLine>
          );
        })}
      </Trace>
    </Row>
  );
}

function answerText(
  data: ChatQuestionData,
  t: TFunction<"translation">,
): string {
  if (!data.answers) return "";
  return data.questions
    .map((question) => {
      const raw =
        data.answers?.[question.customId ?? ""] || data.answers?.[question.id];
      if (raw === undefined || raw === "") return null;
      const values = Array.isArray(raw) ? raw : [raw];
      const labels = values.map((value) =>
        typeof value === "boolean"
          ? t(value ? "chat.question.yes" : "chat.question.no")
          : (question.options.find((o) => o.value === value)?.label ??
            String(value)),
      );
      return `${question.title}: ${labels.join(", ")}`;
    })
    .filter((line) => line !== null)
    .join(" · ");
}

function QuestionRow({ data }: { data: ChatQuestionData }) {
  const { t } = useTranslation();
  return (
    <TraceLine status={data.status === "answered" ? undefined : "pending"}>
      <TraceIcon>
        <MessageCircleQuestionIcon />
      </TraceIcon>
      <TraceTitle>
        {data.status === "answered"
          ? t("chat.question.answered", { answer: answerText(data, t) })
          : data.status === "declined"
            ? t("chat.question.declined")
            : t("chat.question.cancelled")}
      </TraceTitle>
    </TraceLine>
  );
}

function ToolRow({
  step,
  streaming,
}: {
  step: ChatStepTool;
  streaming: boolean;
}) {
  if (step.metadata.subagent)
    return <SubagentRow step={step} streaming={streaming} />;
  if (step.tests) return <TestResultsRow step={step} tests={step.tests} />;
  if (step.metadata.kind === "execute")
    return <TerminalRow step={step} streaming={streaming} />;
  return <GenericToolRow step={step} streaming={streaming} />;
}

function ChatStepRows({
  steps,
  streaming,
}: {
  steps: ChatStep[];
  streaming: boolean;
}) {
  return (
    <Trace>
      {steps.map((step) => {
        switch (step.kind) {
          case "reasoning":
            return (
              <ReasoningRow
                key={step.key}
                part={step.part}
                streaming={streaming}
              />
            );
          case "tool":
            return <ToolRow key={step.key} step={step} streaming={streaming} />;
          case "explore":
            return (
              <ExploreRow
                key={step.key}
                tools={step.tools}
                streaming={streaming}
              />
            );
          case "question":
            return <QuestionRow key={step.key} data={step.data} />;
          default:
            return null;
        }
      })}
    </Trace>
  );
}

/** Steps after which a run of activity folds into a chain of thought. */
const CHAIN_MIN_STEPS = 3;

const failedSteps = (steps: ChatStep[]) =>
  steps.filter(
    (step) =>
      (step.kind === "tool" && step.part.state === "output-error") ||
      (step.kind === "explore" &&
        step.tools.some((tool) => tool.part.state === "output-error")),
  ).length;

/** A run of agent activity between two pieces of text. Long runs follow the
 * AI Elements Chain of Thought pattern: open while the agent works, then
 * folded into one line. */
export function ChatSteps({
  steps,
  streaming,
  active,
}: {
  steps: ChatStep[];
  streaming: boolean;
  /** Whether this run is the one the agent is working on now. */
  active: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<boolean>();
  if (steps.length < CHAIN_MIN_STEPS)
    return <ChatStepRows steps={steps} streaming={streaming} />;

  const running = streaming && active;
  const failed = failedSteps(steps);
  const status: Status = running ? "running" : failed > 0 ? "error" : undefined;
  return (
    <Trace>
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            <TraceIcon>
              <StatusIcon status={status} />
            </TraceIcon>
            <TraceTitle>
              {running
                ? t("chat.chain.working")
                : failed > 0
                  ? t("chat.chain.workedFailed", {
                      count: steps.length,
                      failed,
                    })
                  : t("chat.chain.worked", { count: steps.length })}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted>
          <ChatStepRows steps={steps} streaming={streaming} />
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
