import type { MediaSettingsPatch, MediaSettingsView } from "@darkwrite/common";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import notify from "@/features/notifications/notify";

/** The server's media generation settings, without their secrets. */
export function useMediaSettings() {
  const { t } = useTranslation();
  const [view, setView] = useState<MediaSettingsView | null>(null);

  useEffect(() => {
    DarkwriteAPIClient.media
      .getSettings()
      .match(setView, (error) =>
        notify.error(
          t("settings.media.loadFailed", { message: error.message }),
        ),
      );
  }, [t]);

  const save = useCallback(
    (patch: MediaSettingsPatch) =>
      DarkwriteAPIClient.media
        .saveSettings(patch)
        .andTee((next) => {
          setView(next);
          notify.success(t("settings.media.saved"));
        })
        .orTee((error) =>
          notify.error(
            t("settings.media.saveFailed", { message: error.message }),
          ),
        ),
    [t],
  );

  return { view, save };
}
