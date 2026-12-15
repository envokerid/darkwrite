import { Unplug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import { OynaButton } from "@/components/ui";
import SettingsCard from "@/features/settings/settings-card";
import { useAppStore } from "@/features/store/hooks";

/** Shows the connected server, and lets the user leave it. Leaving reloads
 * into the Connect screen. */
export function ServerSettings() {
  const { t } = useTranslation();
  const store = useAppStore();
  const { url, displayName, color } = DarkwriteAPIClient.server.connection;

  const disconnect = () => {
    const settings = store.getState().settings;
    DarkwriteAPIClient.settings
      .saveUserSettings({
        ...settings,
        client: { ...settings.client, server: null },
      })
      .map(() => location.reload());
  };

  return (
    <SettingsCard>
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <span>{t("server.settings.title")}</span>
          <span className="truncate text-sm text-foreground/70">{url}</span>
          <span className="flex items-center gap-1.5 text-sm text-foreground/70">
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            {t("server.settings.signedInAs", { name: displayName })}
          </span>
        </div>
        <OynaButton onClick={disconnect} className="shrink-0">
          <Unplug size={18} />
          {t("server.settings.disconnect")}
        </OynaButton>
      </div>
    </SettingsCard>
  );
}
