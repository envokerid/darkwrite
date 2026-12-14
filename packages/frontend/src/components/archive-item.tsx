import { IconArrowBackUp, IconTrash } from "@tabler/icons-react";
import type React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { TextTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type ArchiveItemProps = {
  icon: React.ReactNode;
  title: React.ReactNode;
  onOpen?: () => void;
  onRestore: () => void;
  onDelete: () => void;
  className?: string;
};

/** A row of the Archived list in the sidebar: opens on click, with restore
 * and permanent delete buttons. */
export function ArchiveItem({
  icon,
  title,
  onOpen,
  onRestore,
  onDelete,
  className,
}: ArchiveItemProps) {
  const { t } = useTranslation();
  return (
    <div
      tabIndex={0}
      onClick={onOpen}
      className={cn(
        "grid grid-cols-[24px_1fr_24px_24px] gap-1 items-center pr-1 pl-2 py-1 rounded-lg hover:hover-default transition-colors duration-100",
        className,
      )}
    >
      <span className="flex items-center">{icon}</span>
      <span className="whitespace-nowrap text-ellipsis select-none overflow-hidden text-start">
        {title}
      </span>
      <TextTooltip text={t("sidebar.trash.restore")}>
        <Button
          aria-label={t("sidebar.trash.restore")}
          onClick={(e) => {
            e.stopPropagation();
            onRestore();
          }}
          variant={"ghost"}
          className="w-6 h-6 p-0"
        >
          <IconArrowBackUp className="size-4" />
        </Button>
      </TextTooltip>
      <TextTooltip text={t("sidebar.trash.delete")}>
        <Button
          aria-label={t("sidebar.trash.delete")}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          variant={"destructive"}
          className="w-6 h-6 p-0 bg-transparent text-destructive hover:bg-destructive/25 border-none"
        >
          <IconTrash className="size-4" />
        </Button>
      </TextTooltip>
    </div>
  );
}
