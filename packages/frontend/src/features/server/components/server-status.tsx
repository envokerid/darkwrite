import { IconCloudOff } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { TextTooltip } from "@/components/ui/tooltip";
import { useServerStatus } from "../store/live-sync";

/** Shows in the titlebar while the server's event stream is down. */
export function ServerStatus() {
  const online = useServerStatus((s) => s.online);
  const { t } = useTranslation();
  if (online) return null;
  return (
    <TextTooltip text={t("server.status.offlineHint")}>
      <div
        role="status"
        className="flex items-center gap-1.5 rounded-md px-2 h-7 text-xs text-muted-foreground bg-view-2"
      >
        <IconCloudOff size={14} />
        {t("server.status.offline")}
      </div>
    </TextTooltip>
  );
}
