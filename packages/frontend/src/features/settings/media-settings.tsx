import {
  findMediaProvider,
  MEDIA_PROVIDERS,
  MEDIA_QUALITIES,
  type MediaProviderInfo,
  type MediaSettingsPatch,
  type MediaSettingsView,
  mediaModelRef,
  parseMediaModelRef,
} from "@darkwrite/common";
import type { TFunction } from "i18next";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input, Label, OynaButton } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useMediaSettings } from "./hooks/use-media-settings";
import SettingsCard from "./settings-card";

type Save = ReturnType<typeof useMediaSettings>["save"];

const fieldLabel = (t: TFunction, key: string) => {
  switch (key) {
    case "apiKey":
      return t("settings.media.field.apiKey");
    case "apiToken":
      return t("settings.media.field.apiToken");
    case "project":
      return t("settings.media.field.project");
    case "location":
      return t("settings.media.field.location");
    case "serviceAccountJson":
      return t("settings.media.field.serviceAccountJson");
    case "region":
      return t("settings.media.field.region");
    case "accessKeyId":
      return t("settings.media.field.accessKeyId");
    case "secretAccessKey":
      return t("settings.media.field.secretAccessKey");
    case "accessKey":
      return t("settings.media.field.accessKey");
    case "secretKey":
      return t("settings.media.field.secretKey");
    default:
      return key;
  }
};

const textareaClass =
  "border bg-secondary top-highlight w-full min-h-24 rounded-md px-3 py-2 text-sm font-mono focus-visible:ring-1 ring-primary/80 outline-none";

/** What a provider can make, for the provider list. */
function capabilities(t: TFunction, provider: MediaProviderInfo) {
  const video = provider.video;
  return [
    provider.imageModels.length > 0 && t("settings.media.capability.images"),
    video && t("settings.media.capability.videos"),
    video?.referenceImages && t("settings.media.capability.referenceImages"),
    video?.referenceVideos && t("settings.media.capability.referenceVideos"),
  ]
    .filter(Boolean)
    .join(" · ");
}

type ModelKind = "image" | "video";

const makes = (provider: MediaProviderInfo, kind: ModelKind) =>
  kind === "image" ? provider.imageModels.length > 0 : !!provider.video;

const suggestions = (
  provider: MediaProviderInfo | undefined,
  kind: ModelKind,
) => (kind === "image" ? provider?.imageModels : provider?.videoModels) ?? [];

/** Splits a stored `provider:model` default for the two inputs. */
function initialChoice(ref: string | null, options: MediaProviderInfo[]) {
  const parsed = ref ? parseMediaModelRef(ref) : null;
  return parsed
    ? { provider: parsed.providerId, model: parsed.modelId }
    : { provider: options[0]?.id ?? "", model: "" };
}

/** A provider, then a model id as that provider names it. Model ids can
 * hold slashes and colons (`openai/gpt-image-2.6-flare` on Replicate), so
 * they are never typed together with the provider. */
function ModelPicker({
  label,
  kind,
  options,
  provider,
  model,
  onChange,
}: {
  label: string;
  kind: ModelKind;
  options: MediaProviderInfo[];
  provider: string;
  model: string;
  onChange: (provider: string, model: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const current = findMediaProvider(provider);
  const listed = suggestions(current, kind);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-model`}>{label}</Label>
      <div className="flex gap-2">
        <Select
          value={provider}
          // another provider's model id means nothing here
          onValueChange={(next) => onChange(next, "")}
        >
          <SelectTrigger
            className="w-44 shrink-0"
            aria-label={t("settings.media.provider")}
          >
            <SelectValue placeholder={t("settings.media.provider")} />
          </SelectTrigger>
          <SelectContent>
            {options.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          id={`${id}-model`}
          className="min-w-0 flex-1 font-mono"
          list={`${id}-models`}
          value={model}
          disabled={!provider}
          placeholder={listed[0] ?? t("settings.media.modelId")}
          onChange={(e) => onChange(provider, e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <datalist id={`${id}-models`}>
          {listed.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

/** A free text setting with common values to pick from. */
function SuggestField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        className="font-mono"
        list={`${id}-options`}
        value={value}
        placeholder="auto"
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <datalist id={`${id}-options`}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </div>
  );
}

const QUALITY_PROVIDERS = MEDIA_PROVIDERS.filter((p) => p.quality)
  .map((p) => p.name)
  .join(", ");

const orNull = (value: string) => value.trim() || null;

const toRef = (choice: { provider: string; model: string }) => {
  const model = choice.model.trim();
  return choice.provider && model
    ? mediaModelRef(choice.provider, model)
    : null;
};

function DefaultModels({
  view,
  save,
}: {
  view: MediaSettingsView;
  save: Save;
}) {
  const { t } = useTranslation();
  const configured = MEDIA_PROVIDERS.filter((p) => view.providers[p.id]);
  // keep a saved default's provider listed even after its key is removed
  const optionsFor = (kind: ModelKind, ref: string | null) => {
    const saved = ref ? parseMediaModelRef(ref)?.providerId : undefined;
    return MEDIA_PROVIDERS.filter(
      (p) => makes(p, kind) && (configured.includes(p) || p.id === saved),
    );
  };
  const imageOptions = optionsFor("image", view.defaultImageModel);
  const videoOptions = optionsFor("video", view.defaultVideoModel);
  const [image, setImage] = useState(() =>
    initialChoice(view.defaultImageModel, imageOptions),
  );
  const [video, setVideo] = useState(() =>
    initialChoice(view.defaultVideoModel, videoOptions),
  );
  const [imageQuality, setImageQuality] = useState(
    view.defaultImageQuality ?? "",
  );
  const [videoQuality, setVideoQuality] = useState(
    view.defaultVideoQuality ?? "",
  );
  const changed =
    toRef(image) !== view.defaultImageModel ||
    toRef(video) !== view.defaultVideoModel ||
    orNull(imageQuality) !== (view.defaultImageQuality ?? null) ||
    orNull(videoQuality) !== (view.defaultVideoQuality ?? null);

  return (
    <SettingsCard>
      <div className="flex flex-col gap-1">
        <span>{t("settings.media.defaults")}</span>
        <p className="text-sm text-foreground/70">
          {configured.length > 0
            ? t("settings.media.defaultsDescription")
            : t("settings.media.setUpFirst")}
        </p>
      </div>
      {configured.length > 0 && (
        <>
          <ModelPicker
            label={t("settings.media.defaultImageModel")}
            kind="image"
            options={imageOptions}
            {...image}
            onChange={(provider, model) => setImage({ provider, model })}
          />
          <SuggestField
            label={t("settings.media.imageQuality")}
            value={imageQuality}
            options={MEDIA_QUALITIES}
            onChange={setImageQuality}
          />
          <ModelPicker
            label={t("settings.media.defaultVideoModel")}
            kind="video"
            options={videoOptions}
            {...video}
            onChange={(provider, model) => setVideo({ provider, model })}
          />
          <SuggestField
            label={t("settings.media.videoQuality")}
            value={videoQuality}
            options={MEDIA_QUALITIES}
            onChange={setVideoQuality}
          />
          <p className="text-xs text-foreground/60">
            {t("settings.media.qualityHint", { providers: QUALITY_PROVIDERS })}
          </p>
          <div className="flex justify-end">
            <OynaButton
              variant="primary"
              size="sm"
              disabled={!changed}
              onClick={() =>
                save({
                  defaultImageModel: toRef(image),
                  defaultVideoModel: toRef(video),
                  defaultImageQuality: orNull(imageQuality),
                  defaultVideoQuality: orNull(videoQuality),
                })
              }
            >
              {t("settings.media.save")}
            </OynaButton>
          </div>
        </>
      )}
    </SettingsCard>
  );
}

function ProviderForm({
  provider,
  view,
  save,
  onDone,
}: {
  provider: MediaProviderInfo;
  view: MediaSettingsView;
  save: Save;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const stored = view.providers[provider.id];
  const [draft, setDraft] = useState<Record<string, string>>(
    () => stored?.values ?? {},
  );
  const set = (key: string, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const submit = () => {
    const fields: Record<string, string | null> = {};
    for (const field of provider.fields) {
      const value = draft[field.key]?.trim() ?? "";
      // an empty secret keeps the saved one
      if (field.secret && value === "") continue;
      fields[field.key] = value === "" ? null : value;
    }
    const patch: MediaSettingsPatch = { providers: { [provider.id]: fields } };
    save(patch).map(onDone);
  };

  const remove = () => save({ providers: { [provider.id]: null } }).map(onDone);

  return (
    <div className="flex flex-col gap-3 pt-1">
      {provider.fields.map((field) => {
        const inputId = `${id}-${field.key}`;
        const saved = stored?.secretsSet.includes(field.key);
        const placeholder =
          field.secret && saved
            ? t("settings.media.secretSaved")
            : field.placeholder;
        return (
          <div key={field.key} className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>
              {fieldLabel(t, field.key)}
              {field.optional && (
                <span className="text-foreground/60 font-normal">
                  {t("settings.media.optional")}
                </span>
              )}
            </Label>
            {field.multiline ? (
              <textarea
                id={inputId}
                className={textareaClass}
                value={draft[field.key] ?? ""}
                placeholder={placeholder}
                onChange={(e) => set(field.key, e.target.value)}
                spellCheck={false}
              />
            ) : (
              <Input
                id={inputId}
                type={field.secret ? "password" : "text"}
                value={draft[field.key] ?? ""}
                placeholder={placeholder}
                onChange={(e) => set(field.key, e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            )}
          </div>
        );
      })}
      <div className="flex justify-end gap-2">
        {stored && (
          <OynaButton variant="danger" size="sm" onClick={remove}>
            {t("settings.media.remove")}
          </OynaButton>
        )}
        <OynaButton size="sm" onClick={onDone}>
          {t("settings.media.cancel")}
        </OynaButton>
        <OynaButton variant="primary" size="sm" onClick={submit}>
          {t("settings.media.save")}
        </OynaButton>
      </div>
    </div>
  );
}

function ProviderRow({
  provider,
  view,
  save,
}: {
  provider: MediaProviderInfo;
  view: MediaSettingsView;
  save: Save;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const configured = !!view.providers[provider.id];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2">
            {provider.name}
            <span
              className={cn(
                "rounded-full px-2 text-xs",
                configured
                  ? "bg-primary/15 text-primary"
                  : "bg-secondary text-foreground/60",
              )}
            >
              {configured
                ? t("settings.media.configured")
                : t("settings.media.notConfigured")}
            </span>
          </span>
          <span className="truncate text-sm text-foreground/70">
            {capabilities(t, provider)}
          </span>
        </div>
        {!open && (
          <OynaButton
            size="sm"
            className="shrink-0"
            onClick={() => setOpen(true)}
          >
            {configured ? t("settings.media.edit") : t("settings.media.setUp")}
          </OynaButton>
        )}
      </div>
      {open && (
        <ProviderForm
          provider={provider}
          view={view}
          save={save}
          onDone={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** API keys of image and video providers, and the default models agents
 * use. Everything is kept on the server; keys are never shown again. */
export default function MediaSettings() {
  const { t } = useTranslation();
  const { view, save } = useMediaSettings();
  if (!view) return null;

  return (
    <div className="w-full flex flex-col items-center pt-3 gap-4">
      <DefaultModels
        // start over from the saved values after each save
        key={[
          view.defaultImageModel,
          view.defaultVideoModel,
          view.defaultImageQuality,
          view.defaultVideoQuality,
        ].join("|")}
        view={view}
        save={save}
      />
      <SettingsCard>
        <div className="flex flex-col gap-1">
          <span>{t("settings.media.providers")}</span>
          <p className="text-sm text-foreground/70">
            {t("settings.media.providersDescription")}
          </p>
        </div>
        {MEDIA_PROVIDERS.map((provider) => (
          <div key={provider.id} className="flex flex-col gap-4">
            <hr />
            <ProviderRow provider={provider} view={view} save={save} />
          </div>
        ))}
      </SettingsCard>
    </div>
  );
}
