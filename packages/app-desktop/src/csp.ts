import { session } from "electron";
import { isDev } from "./lib/dev";

/** The origins the app may reach on the Darkwrite server: HTTP for calls
 * and images, WebSocket for live editing. */
function serverSources(serverUrl: string | null) {
  if (!serverUrl) return "";
  const url = URL.parse(serverUrl);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:"))
    return "";
  const ws = `${url.protocol === "https:" ? "wss" : "ws"}://${url.host}`;
  return ` ${url.origin} ${ws}`;
}

export function getCSP(serverUrl: string | null = null) {
  const server = serverSources(serverUrl);
  // unsafe-eval is enabled in development only, otherwise vite will explode!
  if (isDev()) {
    return [
      "default-src 'self' chrome-extension://*",
      "script-src 'self' 'unsafe-eval' 'unsafe-inline' blob: chrome-extension://*", // Vite needs eval for HMR
      "style-src 'self' 'unsafe-inline' chrome-extension://*",
      `img-src 'self' data: blob: http://localhost:5173 chrome-extension://*${server}`,
      "font-src 'self' data: chrome-extension://*",
      `connect-src 'self' ws://localhost:5173 http://localhost:5173 chrome-extension://*${server}`, // WebSocket for HMR
      // videos stream from the server through MediaSource (blob:) and hls.js
      `media-src 'self' blob:${server}`,
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");
  } else {
    return [
      "default-src 'self' file:",
      "script-src 'self' file:",
      "style-src 'self' 'unsafe-inline' file:",
      `img-src 'self' data: blob: file:${server}`,
      "font-src 'self' data: file:",
      `connect-src 'self' file:${server}`,
      `media-src 'self' blob: file:${server}`,
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");
  }
}

/** Applies the CSP to every response. `getServerUrl` is read each time, so
 * connecting to another server takes effect without a restart. */
export function setupCsp(getServerUrl: () => string | null) {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [getCSP(getServerUrl())],
      },
    });
  });
}
