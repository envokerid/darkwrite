import type {
  ChatPermissionDescriptor,
  ChatPermissionOption,
} from "@darkwrite/common";
import {
  GlobeIcon,
  PencilIcon,
  ShieldQuestionIcon,
  TerminalIcon,
  TrashIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import { Button } from "@/components/ai-elements/button";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockLine,
} from "@/components/ai-elements/code-block";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemMedia,
  ItemTitle,
} from "@/components/ai-elements/item";
import notify from "@/features/notifications/notify";
import { getOpenStreamId } from "../lib/ipc-chat-transport";
import { changedHunks, lineDiff } from "../lib/line-diff";
import type { ChatStepTool } from "../lib/message-blocks";
import { rawInputField, toolContentOf } from "../lib/tool-content";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function isPermissionDescriptor(
  value: unknown,
): value is ChatPermissionDescriptor {
  return isRecord(value) && Array.isArray(value.options);
}

const KIND_ICONS: Record<string, typeof TerminalIcon> = {
  execute: TerminalIcon,
  edit: PencilIcon,
  delete: TrashIcon,
  fetch: GlobeIcon,
};

/** What the tool is about to do: the command, the URL or the edit. */
function Preview({ step }: { step: ChatStepTool }) {
  const command = step.metadata.command;
  if (command)
    return (
      <CodeBlock size="sm">
        <CodeBlockContent wrap className="max-h-40">
          {command}
        </CodeBlockContent>
      </CodeBlock>
    );
  const diffs = toolContentOf(step.part.input).flatMap((c) =>
    c.type === "diff" ? [c] : [],
  );
  if (diffs.length > 0)
    return (
      <div className="flex flex-col gap-2">
        {diffs.map((diff) => (
          <CodeBlock key={diff.path} size="sm">
            <CodeBlockContent className="max-h-56">
              {changedHunks(lineDiff(diff.oldText ?? "", diff.newText))
                .flat()
                .map((line, index) => (
                  <CodeBlockLine
                    // Lines repeat; their place is their identity.
                    key={index}
                    variant={line.kind === "same" ? "default" : line.kind}
                  >
                    {line.text || " "}
                  </CodeBlockLine>
                ))}
            </CodeBlockContent>
          </CodeBlock>
        ))}
      </div>
    );
  const url = rawInputField(step.part.input, "url");
  return url ? (
    <p className="truncate font-mono text-xs text-muted-foreground">{url}</p>
  ) : null;
}

/** A permission request, as the AI Elements Confirmation pattern shows it:
 * a card outside the trace, since it waits for the person. The answer goes
 * to the agent over IPC, and the stream moves the tool part on. */
export function ChatConfirmation({
  step,
  threadId,
}: {
  step: ChatStepTool;
  threadId: string;
}) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const { part } = step;
  if (part.state !== "approval-requested") return null;
  const title = part.title ?? part.toolName;
  const descriptor = part.approval.descriptor;
  const options: ChatPermissionOption[] = isPermissionDescriptor(descriptor)
    ? descriptor.options
    : [];
  const Icon = KIND_ICONS[step.metadata.kind ?? ""] ?? ShieldQuestionIcon;
  const approvalId = part.approval.id;

  const respond = (optionId: string | null) => {
    const streamId = getOpenStreamId(threadId);
    if (!streamId) {
      notify.error(t("chat.permission.expired"));
      return;
    }
    setSending(true);
    DarkwriteAPIClient.chat.stream
      .respondPermission(streamId, approvalId, optionId)
      .orTee((error) => {
        setSending(false);
        notify.error(error.message);
      });
  };

  return (
    <Item variant="outline" size="sm" className="bg-muted/40">
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{t("chat.permission.title")}</ItemTitle>
        {/* Shell tools title themselves with the command, which the
            preview already shows. */}
        {title !== step.metadata.command && (
          <ItemDescription>{title}</ItemDescription>
        )}
      </ItemContent>
      <ItemFooter className="flex-col items-stretch gap-2">
        <Preview step={step} />
        <ItemActions className="flex-wrap justify-end">
          {options.length === 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={sending}
              onClick={() => respond(null)}
            >
              {t("chat.permission.cancel")}
            </Button>
          )}
          {options.map((option) => (
            <Button
              key={option.optionId}
              size="sm"
              disabled={sending}
              variant={option.kind === "allow_once" ? "default" : "outline"}
              onClick={() => respond(option.optionId)}
            >
              {option.name}
            </Button>
          ))}
        </ItemActions>
      </ItemFooter>
    </Item>
  );
}
