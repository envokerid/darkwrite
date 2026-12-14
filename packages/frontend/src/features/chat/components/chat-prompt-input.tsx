import type {
  ChatAgentCommand,
  ChatAgentProfile,
  ChatConfigOption,
  ChatConfigValue,
  ChatSessionState,
  ChatTokenUsage,
} from "@darkwrite/common";
import { convertFileListToFileUIParts, type FileUIPart } from "ai";
import {
  ArrowUpIcon,
  FileTextIcon,
  ImageIcon,
  ListPlusIcon,
  PlusIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import {
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ai-elements/attachment";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ai-elements/input-group";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ai-elements/item";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ai-elements/trace";
import notify from "@/features/notifications/notify";
import { cn } from "@/lib/utils";
import { ChatContext } from "./chat-context";
import { ChatModelSelector } from "./chat-model-selector";

/** A message written while the agent was still answering. It is sent once
 * the turn ends. */
export interface QueuedChatMessage {
  id: string;
  text: string;
  files: FileUIPart[];
}

export interface ChatPromptSubmission {
  text: string;
  files: FileUIPart[];
}

const MAX_FILE_BYTES = 20 * 1024 * 1024;

const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function toFileList(files: File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  return transfer.files;
}

/** The slash command being typed, if the text is only a command so far. */
const commandQueryOf = (text: string) => /^\/(\S*)$/.exec(text)?.[1];

function CommandList({
  commands,
  active,
  onPick,
}: {
  commands: ChatAgentCommand[];
  active: number;
  onPick: (command: ChatAgentCommand) => void;
}) {
  return (
    <div
      role="listbox"
      className="absolute inset-x-0 bottom-full z-10 mb-3 max-h-64 overflow-y-auto rounded-xl border bg-popover p-1.5 shadow-md"
    >
      {commands.map((command, index) => (
        <Item
          key={command.name}
          role="option"
          aria-selected={index === active}
          size="sm"
          className={cn(
            "w-full cursor-pointer",
            index === active && "bg-accent",
          )}
          onMouseDown={(event) => {
            // Keep the focus in the textarea.
            event.preventDefault();
            onPick(command);
          }}
        >
          <ItemContent>
            <ItemTitle>
              /{command.name}
              {command.hint && (
                <span className="font-normal text-muted-foreground">
                  {command.hint}
                </span>
              )}
            </ItemTitle>
            <ItemDescription className="line-clamp-1">
              {command.description}
            </ItemDescription>
          </ItemContent>
        </Item>
      ))}
    </div>
  );
}

function QueuedMessages({
  queued,
  onRemove,
}: {
  queued: QueuedChatMessage[];
  onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (queued.length === 0) return null;
  return (
    <Trace className="mb-3 rounded-xl border bg-view-2 px-4 py-2.5">
      <TraceLine>
        <TraceIcon>
          <ListPlusIcon />
        </TraceIcon>
        <TraceTitle>
          {t("chat.queue.title", { count: queued.length })}
        </TraceTitle>
      </TraceLine>
      {queued.map((message) => (
        <TraceLine key={message.id}>
          <TraceTitle className="min-w-0 grow truncate text-foreground">
            {message.text}
          </TraceTitle>
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            aria-label={t("chat.queue.remove")}
            onClick={() => onRemove(message.id)}
          >
            <XIcon />
          </InputGroupButton>
        </TraceLine>
      ))}
    </Trace>
  );
}

/** The composer. Built after the AI Elements Prompt Input: attachments
 * above the text, the agent's settings and context usage below it. While the
 * agent answers, new messages go into a queue. */
export function ChatPromptInput({
  busy,
  session,
  agentSettings,
  commands: agentCommands,
  agents,
  agentId,
  tokens,
  queued,
  onSubmit,
  onRemoveQueued,
  onStop,
  onConfigChange,
  onAgentChange,
}: {
  busy: boolean;
  session: ChatSessionState | undefined;
  /** The agent's settings, from its session or the catalog. Undefined while
   * the agent has not reported them yet. */
  agentSettings: ChatConfigOption[] | undefined;
  /** The agent's slash commands. */
  commands: ChatAgentCommand[];
  agents: ChatAgentProfile[];
  /** The chat group's agent. */
  agentId: string;
  tokens: ChatTokenUsage | undefined;
  queued: QueuedChatMessage[];
  onSubmit: (submission: ChatPromptSubmission) => void;
  onRemoveQueued: (id: string) => void;
  onStop: () => void;
  onConfigChange: (configId: string, value: ChatConfigValue) => void;
  onAgentChange: (agentId: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [activeCommand, setActiveCommand] = useState(0);
  const [commandsDismissed, setCommandsDismissed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = commandQueryOf(text);
  const commands =
    query === undefined || commandsDismissed
      ? []
      : agentCommands.filter((c) =>
          c.name.toLowerCase().startsWith(query.toLowerCase()),
        );
  const active = Math.min(activeCommand, Math.max(0, commands.length - 1));

  const addFiles = (added: File[]) => {
    for (const file of added.filter((f) => f.size > MAX_FILE_BYTES))
      notify.error(t("chat.input.fileTooBig", { name: file.name }));
    const accepted = added.filter((f) => f.size <= MAX_FILE_BYTES);
    if (accepted.length > 0) setFiles((current) => [...current, ...accepted]);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const value = text.trim();
    if (!value && files.length === 0) return;
    const picked = files;
    setText("");
    setFiles([]);
    convertFileListToFileUIParts(toFileList(picked)).then(
      (parts) => onSubmit({ text: value, files: parts }),
      () => notify.error(t("chat.input.fileUnreadable")),
    );
  };

  const pickCommand = (command: ChatAgentCommand) => {
    setText(`/${command.name} `);
    setActiveCommand(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (commands.length > 0) {
      const move = (by: number) => {
        event.preventDefault();
        setActiveCommand((active + by + commands.length) % commands.length);
      };
      if (event.key === "ArrowDown") return move(1);
      if (event.key === "ArrowUp") return move(-1);
      if (event.key === "Escape") {
        event.preventDefault();
        setCommandsDismissed(true);
        return;
      }
      if (event.key === "Tab" || event.key === "Enter") {
        event.preventDefault();
        pickCommand(commands[active]);
        return;
      }
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...event.clipboardData.files];
    if (pasted.length === 0) return;
    event.preventDefault();
    addFiles(pasted);
  };

  const onDrop = (event: DragEvent<HTMLFormElement>) => {
    if (event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    addFiles([...event.dataTransfer.files]);
  };

  const canSend = text.trim().length > 0 || files.length > 0;

  return (
    <form
      onSubmit={submit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className="relative"
    >
      <QueuedMessages queued={queued} onRemove={onRemoveQueued} />
      {commands.length > 0 && (
        <CommandList commands={commands} active={active} onPick={pickCommand} />
      )}
      <input
        ref={fileInput}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          addFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      {/* Neutral focus instead of the input group's accent ring. The base
          focus classes carry long variant chains, so these need `!`. */}
      <InputGroup className="rounded-xl bg-view-2 ring-0! focus-within:border-foreground/15!">
        {files.length > 0 && (
          <InputGroupAddon
            align="block-start"
            className="flex-wrap px-3.5 pt-3.5"
          >
            {files.map((file, index) => (
              <Attachment
                // Files have no id; the same file may be added twice.
                key={`${file.name}-${index}`}
                size="sm"
              >
                <AttachmentMedia>
                  {file.type.startsWith("image/") ? (
                    <ImageIcon />
                  ) : (
                    <FileTextIcon />
                  )}
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{file.name}</AttachmentTitle>
                  <AttachmentDescription>
                    {formatBytes(file.size)}
                  </AttachmentDescription>
                </AttachmentContent>
                <AttachmentActions>
                  <AttachmentAction
                    aria-label={t("chat.input.removeFile", {
                      name: file.name,
                    })}
                    onClick={() =>
                      setFiles((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <XIcon />
                  </AttachmentAction>
                </AttachmentActions>
              </Attachment>
            ))}
          </InputGroupAddon>
        )}
        <InputGroupTextarea
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCommandsDismissed(false);
            setActiveCommand(0);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder={t("chat.input.placeholder")}
          className="max-h-48 min-h-20 px-4 py-3"
        />
        <InputGroupAddon align="block-end" className="gap-0.5 px-3 pt-1 pb-3">
          <InputGroupButton
            size="icon-sm"
            variant="ghost"
            aria-label={t("chat.input.attach")}
            onClick={() => fileInput.current?.click()}
          >
            <PlusIcon />
          </InputGroupButton>
          <div className="flex min-w-0 scroll-fade-x scrollbar-none items-center gap-0.5 overflow-x-auto">
            <ChatModelSelector
              options={agentSettings ?? []}
              agents={agents}
              agentId={agentId}
              running={agentSettings !== undefined}
              disabled={busy}
              onChange={onConfigChange}
              onAgentChange={onAgentChange}
            />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {session?.usage && (
              <ChatContext usage={session.usage} tokens={tokens} />
            )}
            {busy && !canSend ? (
              <InputGroupButton
                size="icon-sm"
                variant="secondary"
                className="rounded-full"
                aria-label={t("chat.input.stop")}
                onClick={onStop}
              >
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                size="icon-sm"
                variant="default"
                className="rounded-full"
                aria-label={busy ? t("chat.input.queue") : t("chat.input.send")}
                disabled={!canSend}
              >
                {busy ? <ListPlusIcon /> : <ArrowUpIcon />}
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
