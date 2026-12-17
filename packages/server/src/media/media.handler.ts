import type { IMediaAPI, MediaSettingsPatch } from "@darkwrite/common";
import {
  type IMediaSettingsService,
  toMediaSettingsView,
} from "./media-settings.service";

/** Media generation settings for the apps. Secrets go in, never out. */
export function MediaAPI(settings: IMediaSettingsService): IMediaAPI {
  return {
    getSettings: () =>
      settings.load().map(() => toMediaSettingsView(settings.get())),
    saveSettings: (patch: MediaSettingsPatch) =>
      settings.save(patch).map(toMediaSettingsView),
  };
}
