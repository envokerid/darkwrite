import type { ChatNoticeData, DarkwriteChatMessage } from "@darkwrite/common";
import type { FileUIPart } from "ai";
import {
  CheckIcon,
  CircleAlertIcon,
  CopyIcon,
  FileTextIcon,
  HistoryIcon,
  InfoIcon,
  PencilIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { type ComponentProps, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Attachment,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ai-elements/attachment";
import { Bubble, BubbleContent } from "@/components/ai-elements/bubble";
import { Button } from "@/components/ai-elements/button";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ai-elements/item";
import { Marker, MarkerContent } from "@/components/ai-elements/marker";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@/components/ai-elements/message";
import { Textarea } from "@/components/ai-elements/textarea";
import { TextTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { layoutOf, messageText } from "../lib/message-blocks";
import { ChatConfirmation } from "./chat-confirmation";
import { ChatFileTree } from "./chat-file-tree";
import { ChatMarkdown } from "./chat-markdown";
import { ChatPlan } from "./chat-plan";
import { ChatQuestionForm } from "./chat-question";
import { ChatSources } from "./chat-sources";
import { ChatSteps } from "./chat-steps";

function MessageAction({
  label,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <TextTooltip text={label}>
      <Button variant="ghost" size="icon-xs" aria-label={label} {...props} />
    </TextTooltip>
  );
}

function CopyAction({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <MessageAction
      label={copied ? t("chat.message.copied") : t("chat.message.copy")}
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </MessageAction>
  );
}

const fileParts = (message: DarkwriteChatMessage) =>
  message.parts.filter((p): p is FileUIPart => p.type === "file");

function UserFiles({ files }: { files: FileUIPart[] }) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {files.map((file, index) =>
        file.mediaType.startsWith("image/") && file.url.startsWith("data:") ? (
          <img
            // Files have no id; their place in the message is stable.
            key={index}
            src={file.url}
            alt={file.filename ?? ""}
            className="max-h-40 max-w-60 rounded-lg border object-cover"
          />
        ) : (
          <Attachment key={index} size="sm">
            <AttachmentMedia>
              <FileTextIcon />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>
                {file.filename ?? file.mediaType}
              </AttachmentTitle>
            </AttachmentContent>
          </Attachment>
        ),
      )}
    </div>
  );
}

function UserMessage({
  message,
  onEdit,
}: {
  message: DarkwriteChatMessage;
  onEdit?: (text: string) => void;
}) {
  const { t } = useTranslation();
  const text = messageText(message);
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null && onEdit)
    return (
      <Message align="end">
        <MessageContent className="w-full max-w-xl gap-2">
          <Textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setDraft(null);
              if (e.key === "Enter" && !e.shiftKey && draft.trim()) {
                e.preventDefault();
                onEdit(draft.trim());
                setDraft(null);
              }
            }}
            className="min-h-20"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {t("chat.dialog.cancel")}
            </Button>
            <Button
              size="sm"
              disabled={!draft.trim()}
              onClick={() => {
                onEdit(draft.trim());
                setDraft(null);
              }}
            >
              {t("chat.message.resend")}
            </Button>
          </div>
        </MessageContent>
      </Message>
    );

  return (
    <Message align="end" className="group/user-message">
      <MessageContent className="gap-1.5">
        <UserFiles files={fileParts(message)} />
        {text && (
          <Bubble variant="secondary">
            <BubbleContent className="whitespace-pre-wrap">
              {text}
            </BubbleContent>
          </Bubble>
        )}
        <MessageFooter className="justify-end gap-1 opacity-0 transition-opacity group-hover/user-message:opacity-100 focus-within:opacity-100">
          {text && <CopyAction text={text} />}
          {onEdit && (
            <MessageAction
              label={t("chat.message.edit")}
              onClick={() => setDraft(text)}
            >
              <PencilIcon />
            </MessageAction>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}

function Notice({ data }: { data: ChatNoticeData }) {
  const Icon =
    data.severity === "error"
      ? CircleAlertIcon
      : data.severity === "warning"
        ? TriangleAlertIcon
        : InfoIcon;
  return (
    <Item
      variant="outline"
      size="sm"
      className={cn(data.severity === "error" && "text-destructive")}
    >
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{data.title}</ItemTitle>
        {data.description && (
          <ItemDescription>{data.description}</ItemDescription>
        )}
      </ItemContent>
    </Item>
  );
}

const formatSeconds = (ms: number) =>
  ms < 60_000
    ? `${(ms / 1000).toFixed(1)}s`
    : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;

/** The model and the time the answer took, under the answer. */
function AnswerInfo({ message }: { message: DarkwriteChatMessage }) {
  const metadata = message.metadata;
  const model = metadata?.config?.model;
  const parts = [
    typeof model === "string" ? model.split("/").at(-1) : undefined,
    metadata?.durationMs !== undefined
      ? formatSeconds(metadata.durationMs)
      : undefined,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span className="ml-1 truncate text-xs text-muted-foreground">
      {parts.join(" · ")}
    </span>
  );
}

/** A turn that changed files, as the AI Elements Checkpoint. Restoring
 * drops the messages after it; the files stay as they are. */
function Checkpoint({
  files,
  onRestore,
}: {
  files: number;
  onRestore?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Marker variant="separator">
      <MarkerContent className="inline-flex items-center gap-2">
        <HistoryIcon className="size-3.5" />
        {t("chat.checkpoint.label", { count: files })}
        {onRestore && (
          <TextTooltip text={t("chat.checkpoint.restoreHint")}>
            <Button size="xs" variant="outline" onClick={onRestore}>
              {t("chat.checkpoint.restore")}
            </Button>
          </TextTooltip>
        )}
      </MarkerContent>
    </Marker>
  );
}

function AssistantMessage({
  message,
  threadId,
  streaming,
  onRegenerate,
  onRestore,
}: {
  message: DarkwriteChatMessage;
  threadId: string;
  streaming: boolean;
  onRegenerate?: () => void;
  onRestore?: () => void;
}) {
  const { blocks, sources, files, checkpoint } = layoutOf(message);
  const text = messageText(message);
  const lastBlock = blocks.at(-1);
  const { t } = useTranslation();

  return (
    <>
      <Message>
        <MessageContent className="w-full gap-3">
          {blocks.map((block) => {
            switch (block.kind) {
              case "text":
                return (
                  <ChatMarkdown
                    key={block.key}
                    isStreaming={streaming && block.part.state === "streaming"}
                    citations={block.part.citations}
                  >
                    {block.part.text}
                  </ChatMarkdown>
                );
              case "steps":
                return (
                  <ChatSteps
                    key={block.key}
                    steps={block.steps}
                    streaming={streaming}
                    active={block === lastBlock}
                  />
                );
              case "approval":
                return (
                  <ChatConfirmation
                    key={block.key}
                    step={block.step}
                    threadId={threadId}
                  />
                );
              case "question":
                return (
                  <ChatQuestionForm
                    key={block.key}
                    questionId={block.id}
                    data={block.data}
                    threadId={threadId}
                  />
                );
              case "plan":
                return (
                  <ChatPlan
                    key={block.key}
                    data={block.data}
                    streaming={streaming}
                  />
                );
              case "notice":
                return <Notice key={block.key} data={block.data} />;
              case "image":
                return (
                  <img
                    key={block.key}
                    src={block.part.url}
                    alt=""
                    className="max-w-full rounded-md"
                  />
                );
              default:
                return null;
            }
          })}
          {!streaming && sources.length > 0 && (
            <ChatSources sources={sources} />
          )}
          {files && <ChatFileTree data={files} />}
          {!streaming && (
            <MessageFooter className="gap-1 px-0">
              {text && <CopyAction text={text} />}
              {onRegenerate && (
                <MessageAction
                  label={t("chat.message.retry")}
                  onClick={onRegenerate}
                >
                  <RotateCcwIcon />
                </MessageAction>
              )}
              <AnswerInfo message={message} />
            </MessageFooter>
          )}
        </MessageContent>
      </Message>
      {!streaming && checkpoint && (
        <Checkpoint files={checkpoint.files} onRestore={onRestore} />
      )}
    </>
  );
}

export function ChatMessage({
  message,
  threadId,
  isStreaming,
  onRegenerate,
  onEdit,
  onRestore,
}: {
  message: DarkwriteChatMessage;
  threadId: string;
  /** Whether this message is the one currently being written. */
  isStreaming: boolean;
  onRegenerate?: () => void;
  /** Sends an edited version of a user message in its place. */
  onEdit?: (text: string) => void;
  /** Drops the messages after this one. */
  onRestore?: () => void;
}) {
  if (message.role === "user")
    return <UserMessage message={message} onEdit={onEdit} />;
  return (
    <AssistantMessage
      message={message}
      threadId={threadId}
      streaming={isStreaming}
      onRegenerate={onRegenerate}
      onRestore={onRestore}
    />
  );
}
