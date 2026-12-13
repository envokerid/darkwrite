import type { ChatTokenUsage, ChatUsage } from "@darkwrite/common";
import { useTranslation } from "react-i18next";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ai-elements/hover-card";
import { InputGroupButton } from "@/components/ai-elements/input-group";
import { Progress } from "@/components/ai-elements/progress";

export function formatTokens(value: number) {
  if (value < 1000) return String(value);
  if (value < 1_000_000)
    return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function Ring({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 16 16" className="size-5 -rotate-90" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="2"
        className="stroke-neutral-700"
      />
      <circle
        cx="8"
        cy="8"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={RING_LENGTH}
        strokeDashoffset={RING_LENGTH * (1 - percent / 100)}
        // Nearly full turns red through the trigger's text color.
        className={percent >= 90 ? "stroke-current" : "stroke-neutral-300"}
      />
    </svg>
  );
}

/** How full the agent's context window is, with the token counts of the
 * last answer. The AI Elements Context pattern. */
export function ChatContext({
  usage,
  tokens,
}: {
  usage: ChatUsage;
  /** Token counts of the newest answer, when the agent reported them. */
  tokens: ChatTokenUsage | undefined;
}) {
  const { t } = useTranslation();
  const percent =
    usage.size > 0
      ? Math.min(100, Math.round((usage.used / usage.size) * 100))
      : 0;
  // Large windows round a few thousand tokens down to 0%.
  const shown = usage.used > 0 && percent < 1 ? "<1" : String(percent);
  const rows = [
    { label: t("chat.context.input"), value: tokens?.inputTokens },
    { label: t("chat.context.output"), value: tokens?.outputTokens },
    { label: t("chat.context.reasoning"), value: tokens?.reasoningTokens },
    { label: t("chat.context.cached"), value: tokens?.cachedInputTokens },
  ].filter((row): row is { label: string; value: number } => !!row.value);

  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={
          <InputGroupButton
            size="icon-sm"
            variant="ghost"
            aria-label={t("chat.context.label", { percent: shown })}
            className={percent >= 90 ? "text-destructive" : undefined}
          />
        }
      >
        <Ring percent={percent} />
      </HoverCardTrigger>
      <HoverCardContent className="flex w-64 flex-col gap-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{t("chat.context.title")}</span>
          <span className="text-muted-foreground">
            {formatTokens(usage.used)} / {formatTokens(usage.size)}
          </span>
        </div>
        <Progress value={percent} aria-label={t("chat.context.used")} />
        {rows.length > 0 && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">
              {t("chat.context.lastAnswer")}
            </span>
            {rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{row.label}</span>
                <span>{formatTokens(row.value)}</span>
              </div>
            ))}
          </div>
        )}
        {usage.cost && (
          <div className="flex justify-between gap-3 border-t pt-2 text-sm">
            <span className="text-muted-foreground">
              {t("chat.context.cost")}
            </span>
            <span>
              {new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: usage.cost.currency,
                maximumFractionDigits: 4,
              }).format(usage.cost.amount)}
            </span>
          </div>
        )}
      </HoverCardContent>
    </HoverCard>
  );
}
