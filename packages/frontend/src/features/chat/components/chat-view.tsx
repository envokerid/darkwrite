import { type Chat, useChat } from "@ai-sdk/react";
import {
  type ChatConfigValue,
  type DarkwriteChatMessage,
  generateId,
} from "@darkwrite/common";
import type { FileUIPart } from "ai";
import { MessagesSquareIcon, RotateCcwIcon, Settings2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { DarkwriteAPIClient } from "@/api/api-client";
import { Button } from "@/components/ai-elements/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ai-elements/empty";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ai-elements/message-scroller";
import { Spinner } from "@/components/ai-elements/spinner";
import { TextTooltip } from "@/components/ui/tooltip";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { getThreadChat } from "../lib/chat-registry";
import { turnBody } from "../lib/ipc-chat-transport";
import { reportChatError } from "../lib/report-chat-error";
import {
  openChatSession,
  setChatConfigOption,
  updateChatThread,
} from "../store/chat.thunk";
import {
  selectChatAgentProfiles,
  selectChatGroupById,
  selectChatSession,
  selectChatThreadById,
} from "../store/chat-selectors";
import { chatActions } from "../store/chat-slice";
import { ChatMessage } from "./chat-message";
import {
  ChatPromptInput,
  type ChatPromptSubmission,
  type QueuedChatMessage,
} from "./chat-prompt-input";

const TITLE_LENGTH = 60;

const ENTER_ANIMATION =
  "animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none";

const filesOf = (message: DarkwriteChatMessage) =>
  message.parts.filter((p): p is FileUIPart => p.type === "file");

function ThreadConversation({
  chat,
  groupId,
  threadId,
}: {
  chat: Chat<DarkwriteChatMessage>;
  groupId: string;
  threadId: string;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const {
    messages,
    status,
    error,
    sendMessage,
    stop,
    regenerate,
    setMessages,
    clearError,
  } = useChat({ chat });
  const group = useAppSelector((s) => selectChatGroupById(s, groupId));
  const thread = useAppSelector((s) => selectChatThreadById(s, threadId));
  const session = useAppSelector((s) => selectChatSession(s, threadId));
  const profiles = useAppSelector(selectChatAgentProfiles);
  const agentName =
    session?.agentName ??
    profiles.find((p) => p.id === group?.agentProfileId)?.name;
  const busy = status === "submitted" || status === "streaming";
  const [queued, setQueued] = useState<QueuedChatMessage[]>([]);
  // The message scroller only remembers anchors it scrolled to itself. Older
  // user messages stay "unhandled", and the next content change that keeps
  // the item count (the spinner swapped for the reply) jumps to the first of
  // them. Only messages sent while this view is open act as anchors.
  const [history] = useState(() => new Set(messages.map((m) => m.id)));
  const body = turnBody(group?.agentConfig ?? null);

  // Open the agent session early, so its models and commands show before
  // the first message.
  useEffect(() => {
    reportChatError(dispatch(openChatSession(threadId)));
  }, [dispatch, threadId]);

  const dispatchTurn = ({ text, files }: ChatPromptSubmission) => {
    // Name a fresh thread after its first message, as AnythingLLM does.
    if (
      messages.length === 0 &&
      text &&
      thread?.title === t("chat.thread.defaultTitle")
    )
      dispatch(
        updateChatThread({
          id: threadId,
          title: text.split("\n")[0].slice(0, TITLE_LENGTH),
        }),
      );
    sendMessage(
      {
        text,
        files,
        metadata: { createdAt: new Date().toISOString() },
      },
      { body },
    );
  };

  const submit = (submission: ChatPromptSubmission) => {
    if (busy) {
      setQueued((current) => [...current, { id: generateId(), ...submission }]);
      return;
    }
    dispatchTurn(submission);
  };

  // Send the next queued message once the agent is done.
  const next = queued[0];
  useEffect(() => {
    if (status !== "ready" || !next) return;
    setQueued((current) => current.slice(1));
    dispatchTurn(next);
    // dispatchTurn changes every render; the status change is the trigger.
  }, [status, next]);

  const edit = (message: DarkwriteChatMessage, text: string) =>
    sendMessage(
      {
        text,
        files: filesOf(message),
        messageId: message.id,
        metadata: { createdAt: new Date().toISOString() },
      },
      { body },
    );

  const restore = (index: number) => {
    const kept = messages.slice(0, index + 1);
    setMessages(kept);
    reportChatError(DarkwriteAPIClient.chat.saveMessages(threadId, kept));
  };

  const changeConfig = (configId: string, value: ChatConfigValue) =>
    reportChatError(
      dispatch(setChatConfigOption({ threadId, groupId, configId, value })),
    );

  const last = messages.at(-1);
  const lastAnswer = messages.findLast((m) => m.role === "assistant");
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/50 px-4 py-2">
        <div className="min-w-0 grow">
          <div className="truncate text-sm font-medium">{thread?.title}</div>
          <div className="truncate text-xs text-muted-foreground">
            {group?.title}
            {agentName && ` · ${agentName}`}
          </div>
        </div>
        <TextTooltip text={t("chat.group.settings")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("chat.group.settings")}
            onClick={() =>
              dispatch(
                chatActions.openDialog({ kind: "groupSettings", id: groupId }),
              )
            }
          >
            <Settings2Icon />
          </Button>
        </TextTooltip>
      </div>
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="grow">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-3xl px-4 py-6">
              {messages.length === 0 && (
                <Empty className="h-full">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessagesSquareIcon />
                    </EmptyMedia>
                    <EmptyTitle>{t("chat.empty.title")}</EmptyTitle>
                    <EmptyDescription>
                      {t("chat.empty.description", { agent: agentName ?? "" })}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
              {messages.map((message, index) => (
                <MessageScrollerItem
                  key={message.id}
                  messageId={message.id}
                  scrollAnchor={
                    message.role === "user" && !history.has(message.id)
                  }
                  className={
                    message.role === "user" ? ENTER_ANIMATION : undefined
                  }
                >
                  <ChatMessage
                    message={message}
                    threadId={threadId}
                    isStreaming={busy && message.id === last?.id}
                    onRegenerate={
                      !busy &&
                      message.id === last?.id &&
                      message.role === "assistant"
                        ? () => regenerate({ messageId: message.id, body })
                        : undefined
                    }
                    onEdit={busy ? undefined : (text) => edit(message, text)}
                    onRestore={
                      !busy && index < messages.length - 1
                        ? () => restore(index)
                        : undefined
                    }
                  />
                </MessageScrollerItem>
              ))}
              {status === "submitted" && (
                <Spinner className="text-muted-foreground" />
              )}
              {error && (
                <div className="flex items-start gap-2 text-sm text-destructive">
                  <p className="grow whitespace-pre-wrap">{error.message}</p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      clearError();
                      regenerate({ body });
                    }}
                  >
                    <RotateCcwIcon />
                    {t("chat.message.retry")}
                  </Button>
                </div>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>
      <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col px-4 pb-4">
        <ChatPromptInput
          busy={busy}
          session={session}
          agentName={agentName}
          tokens={lastAnswer?.metadata?.tokens}
          queued={queued}
          onSubmit={submit}
          onRemoveQueued={(id) =>
            setQueued((current) => current.filter((m) => m.id !== id))
          }
          onStop={() => stop()}
          onConfigChange={changeConfig}
        />
      </div>
    </div>
  );
}

/** Route element for `/chat/:groupId/:threadId`. */
export function ChatView() {
  const { groupId, threadId } = useParams();
  const [chat, setChat] = useState<{
    threadId: string;
    chat: Chat<DarkwriteChatMessage>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!threadId) return;
    let cancelled = false;
    setError(null);
    getThreadChat(threadId).match(
      (loaded) => {
        if (!cancelled) setChat({ threadId, chat: loaded });
      },
      (e) => {
        if (!cancelled) setError(e.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  if (error) return <p className="p-4 text-sm text-destructive">{error}</p>;
  if (!groupId || !threadId || chat?.threadId !== threadId)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="text-muted-foreground" />
      </div>
    );
  return (
    <ThreadConversation
      key={threadId}
      chat={chat.chat}
      groupId={groupId}
      threadId={threadId}
    />
  );
}
