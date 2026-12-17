import {
  type DwResultAsync,
  EMPTY_MEDIA_SETTINGS,
  findMediaProvider,
  type MediaSettings,
  type MediaSettingsPatch,
  MediaSettingsSchema,
  type MediaSettingsView,
  parseJson,
  validateSchema,
} from "@darkwrite/common";
import { ok, okAsync } from "neverthrow";
import { pathExists, readFileUtf8, writeSecretFileUtf8 } from "@/lib/fs";
import log from "@/lib/log";

/** What apps may see of the settings: everything but the secrets. */
export function toMediaSettingsView(settings: MediaSettings) {
  const providers: MediaSettingsView["providers"] = {};
  for (const [id, values] of Object.entries(settings.credentials)) {
    const fields = findMediaProvider(id)?.fields ?? [];
    const isSecret = (key: string) =>
      fields.find((f) => f.key === key)?.secret ?? true;
    const entries = Object.entries(values).filter(([, v]) => v !== "");
    providers[id] = {
      values: Object.fromEntries(entries.filter(([k]) => !isSecret(k))),
      secretsSet: entries.filter(([k]) => isSecret(k)).map(([k]) => k),
    };
  }
  return {
    providers,
    defaultImageModel: settings.defaultImageModel,
    defaultVideoModel: settings.defaultVideoModel,
    defaultImageQuality: settings.defaultImageQuality,
    defaultVideoQuality: settings.defaultVideoQuality,
  } satisfies MediaSettingsView;
}

/** Applies a patch; see {@link MediaSettingsPatch} for its rules. */
export function patchMediaSettings(
  settings: MediaSettings,
  patch: MediaSettingsPatch,
): MediaSettings {
  const credentials = { ...settings.credentials };
  for (const [id, fields] of Object.entries(patch.providers ?? {})) {
    if (fields === null) {
      delete credentials[id];
      continue;
    }
    const next = { ...credentials[id] };
    for (const [key, value] of Object.entries(fields)) {
      if (value === null || value.trim() === "") delete next[key];
      else next[key] = value.trim();
    }
    if (Object.keys(next).length === 0) delete credentials[id];
    else credentials[id] = next;
  }
  const pick = (next: string | null | undefined, current: string | null) =>
    next === undefined ? current : next?.trim() || null;
  return {
    credentials,
    defaultImageModel: pick(
      patch.defaultImageModel,
      settings.defaultImageModel,
    ),
    defaultVideoModel: pick(
      patch.defaultVideoModel,
      settings.defaultVideoModel,
    ),
    defaultImageQuality: pick(
      patch.defaultImageQuality,
      settings.defaultImageQuality,
    ),
    defaultVideoQuality: pick(
      patch.defaultVideoQuality,
      settings.defaultVideoQuality,
    ),
  };
}

/** Stores the API keys of image and video providers in a file only the
 * server reads. Like the chat agent profiles, they stay out of the user
 * settings, which every app gets as a whole. */
export function MediaSettingsService(filePath: string) {
  let settings: MediaSettings = EMPTY_MEDIA_SETTINGS;

  const load = (): DwResultAsync<void> =>
    pathExists(filePath).andThen((exists) =>
      exists
        ? readFileUtf8(filePath)
            .andThen((text) =>
              parseJson(text).mapErr(() => ({
                message: "The media providers file is not valid JSON.",
              })),
            )
            .andThen(validateSchema(MediaSettingsSchema))
            .map((loaded) => {
              settings = loaded;
            })
            .orElse((error) => {
              // keep the file as it is, so the keys in it are not lost
              log.error("Could not read the media providers.", error.message);
              return ok();
            })
        : okAsync(undefined),
    );

  const get = () => settings;

  const save = (patch: MediaSettingsPatch): DwResultAsync<MediaSettings> => {
    const next = patchMediaSettings(settings, patch);
    return validateSchema(MediaSettingsSchema)(next)
      .asyncAndThen((valid) =>
        writeSecretFileUtf8(filePath, JSON.stringify(valid, null, 2)).map(
          () => valid,
        ),
      )
      .map((valid) => {
        settings = valid;
        return valid;
      });
  };

  return { load, get, save };
}

export type IMediaSettingsService = ReturnType<typeof MediaSettingsService>;
