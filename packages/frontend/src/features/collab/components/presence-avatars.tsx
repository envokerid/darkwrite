import { useTranslation } from "react-i18next";
import { TextTooltip } from "@/components/ui/tooltip";
import { usePresence } from "../hooks/use-presence";

const MAX_SHOWN = 4;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

/** The faces of everyone editing this note. Hidden when you're alone. */
export function PresenceAvatars({ noteId }: { noteId: string }) {
  const participants = usePresence(noteId);
  const { t } = useTranslation();
  if (participants.length < 2) return null;

  const shown = participants.slice(0, MAX_SHOWN);
  const hidden = participants.slice(MAX_SHOWN);
  return (
    <div className="flex items-center -space-x-1.5 px-1">
      <span className="sr-only">
        {t("collab.presence.label", { count: participants.length })}
      </span>
      {shown.map((p) => (
        <TextTooltip
          key={p.key}
          text={p.isSelf ? t("collab.presence.you", { name: p.name }) : p.name}
        >
          <div
            data-testid="presence-avatar"
            className="size-7 rounded-full grid place-items-center text-[11px] font-semibold text-white ring-2 ring-background select-none"
            style={{ backgroundColor: p.color }}
          >
            {initials(p.name)}
          </div>
        </TextTooltip>
      ))}
      {hidden.length > 0 && (
        <TextTooltip text={hidden.map((p) => p.name).join(", ")}>
          <div className="size-7 rounded-full grid place-items-center text-[11px] font-semibold bg-view-2 ring-2 ring-background select-none">
            +{hidden.length}
          </div>
        </TextTooltip>
      )}
    </div>
  );
}
