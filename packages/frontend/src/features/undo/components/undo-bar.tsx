import { IconArrowBackUp } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { SidebarItem } from "@/features/sidebar/sidebar-item";
import { cn } from "@/lib/utils";
import { UNDO_WINDOW_MS, undo, useUndoStore } from "../undo-store";

/** Offers to undo the last archive or delete for a few seconds. */
export function UndoBar({ className }: { className?: string }) {
  const { t } = useTranslation();
  const entry = useUndoStore((s) => s.entry);
  if (!entry) return null;

  return (
    <SidebarItem
      // Remount per offer, so the countdown starts over.
      key={entry.id}
      onClick={undo}
      className={cn(
        "relative overflow-hidden opacity-100 animate-in fade-in slide-in-from-bottom-1 duration-150",
        className,
      )}
    >
      <IconArrowBackUp size={18} />
      <span className="grow truncate text-start">{entry.label}</span>
      <span className="font-medium text-primary">{t("undo.undo")}</span>
      <span
        aria-hidden
        className="absolute bottom-0 left-0 h-0.5 w-full origin-left bg-primary/50"
        style={{
          animation: `undo-countdown ${UNDO_WINDOW_MS}ms linear forwards`,
        }}
      />
    </SidebarItem>
  );
}
