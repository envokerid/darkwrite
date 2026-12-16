import {
  type DarkwriteUserSettings,
  type DwError,
  normalizeServerUrl,
  type ServerConnection,
} from "@darkwrite/common";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import { Button, Input, Label } from "@/components/ui";
import { isNativeApp } from "@/features/mobile/native-app";
import { cn } from "@/lib/utils";
import { PRESENCE_COLORS, randomPresenceColor } from "../lib/presence-colors";

/** The server this page came from, when the server hosts the web app. The
 * phone apps load their pages from the app itself. */
const pageOrigin = () =>
  location.protocol.startsWith("http") && !isNativeApp() ? location.origin : "";

/**
 * Asks which Darkwrite server to use and who this app is there. Saving
 * reloads the app: the desktop app only lets pages reach a server named in
 * its settings, so the connection is checked after the reload.
 */
export function ConnectScreen({
  settings,
  error,
}: {
  settings: DarkwriteUserSettings;
  error?: DwError;
}) {
  const { t } = useTranslation();
  const saved = settings.client.server;
  const [url, setUrl] = useState(saved?.url ?? pageOrigin());
  const [token, setToken] = useState(saved?.token ?? "");
  const [displayName, setDisplayName] = useState(saved?.displayName ?? "");
  const [color, setColor] = useState<string>(
    saved?.color ?? randomPresenceColor(),
  );
  const [saving, setSaving] = useState(false);

  const canConnect =
    url.trim() !== "" && token.trim() !== "" && displayName.trim() !== "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canConnect) return;
    setSaving(true);
    const server: ServerConnection = {
      url: normalizeServerUrl(url),
      token: token.trim(),
      displayName: displayName.trim(),
      color,
    };
    DarkwriteAPIClient.settings
      .saveUserSettings({ ...settings, client: { ...settings.client, server } })
      .map(() => location.reload());
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-background text-base fade-in">
      <div className="fixed left-0 right-0 top-0 h-12 titlebar" />
      <form
        onSubmit={submit}
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border bg-view-1 p-8"
      >
        <img src="darkwrite_icon.png" alt="" className="size-12" />
        <div>
          <h1 className="text-2xl font-semibold">
            {t("server.connect.title")}
          </h1>
          <p className="mt-1 text-sm text-foreground/70">
            {t("server.connect.description")}
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
          >
            {error.message}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="server-url">{t("server.connect.url")}</Label>
          <Input
            id="server-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://192.168.1.10:8787"
            type="url"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="server-token">{t("server.connect.token")}</Label>
          <Input
            id="server-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="server-name">{t("server.connect.displayName")}</Label>
          <Input
            id="server-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={t("server.connect.displayNameHint")}
            autoComplete="nickname"
          />
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">
            {t("server.connect.color")}
          </legend>
          <div className="flex gap-2">
            {PRESENCE_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={swatch}
                aria-pressed={color === swatch}
                onClick={() => setColor(swatch)}
                className={cn(
                  "size-7 rounded-full ring-offset-2 ring-offset-background transition-shadow",
                  color === swatch && "ring-2 ring-foreground",
                )}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </fieldset>
        <Button type="submit" disabled={!canConnect || saving}>
          {t("server.connect.submit")}
        </Button>
      </form>
    </div>
  );
}
