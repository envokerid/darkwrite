import { Capacitor, registerPlugin } from "@capacitor/core";
import { buildDwError, type DwResultAsync } from "@darkwrite/common";
import { errAsync, okAsync, ResultAsync } from "neverthrow";

/** The Android app's own plugin, `LocalNetworkPlugin.java`. */
const LocalNetwork = registerPlugin<{
  request(): Promise<{ granted: boolean }>;
}>("LocalNetwork");

const PRIVATE_IPV4 = [
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
];

/** Whether a host name points into the local network: a private or
 * link-local address, an mDNS `.local` name or a bare machine name. */
export const isLocalNetworkHost = (host: string) => {
  const name = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (PRIVATE_IPV4.some((range) => range.test(name))) return true;
  if (/^f[cd][0-9a-f]{2}:|^fe80:/.test(name)) return true;
  if (name.endsWith(".local")) return true;
  return !name.includes(".") && !name.includes(":") && name !== "localhost";
};

/** Makes sure the Android app may reach a server on the local network,
 * asking the first time. Android 17 drops such connections without the
 * permission, so they would only time out. Elsewhere there's nothing to do;
 * iOS asks on its own the first time the app connects. */
export function ensureLocalNetworkAccess(url: string): DwResultAsync<void> {
  if (Capacitor.getPlatform() !== "android" || !URL.canParse(url))
    return okAsync();
  const { hostname } = new URL(url);
  if (!isLocalNetworkHost(hostname)) return okAsync();
  return ResultAsync.fromPromise(LocalNetwork.request(), (cause) =>
    buildDwError("Couldn't ask for local network access.", String(cause)),
  ).andThen(({ granted }) =>
    granted
      ? okAsync()
      : errAsync(
          buildDwError(
            `Darkwrite needs local network access to reach ${hostname}. Allow it in Android's settings for Darkwrite, under Permissions.`,
          ),
        ),
  );
}
