# Darkwrite for Android and iOS

The web app from `packages/frontend` in a [Capacitor](https://capacitorjs.com)
shell. It connects to a Darkwrite server like the desktop app and the browser
do, with the same live editing and chats. Below 768 px wide the sidebar turns
into a drawer; that layout lives in the frontend, so it also applies to a
narrow browser window.

## Requirements

- Node 24 (`nvm use` reads the repository's `.nvmrc`)
- Android: JDK 21 and the Android SDK with platform 37. Set `ANDROID_HOME`.
- iOS: a Mac with Xcode 26.

## Build

```bash
pnpm --filter @darkwrite/app-mobile bundle   # build the web app, copy it in
pnpm --filter @darkwrite/app-mobile apk      # Android debug APK
pnpm --filter @darkwrite/app-mobile android  # open in Android Studio
pnpm --filter @darkwrite/app-mobile ios      # open in Xcode
```

The APK lands in `android/app/build/outputs/apk/debug/`. Run `bundle` after
every frontend change: the native projects ship a copy of `frontend/dist`.

## Connecting to a server

The app asks for the server address and token on first start. Plain
`http://` addresses work, so a server on your home network or a Tailscale
address is fine; use `https://` for anything on the internet (see the server
README). This is why the Android project allows cleartext and mixed content,
and why the iOS `Info.plist` relaxes App Transport Security and asks for
local network access.

On Android 17 and later, the app asks for local network access ("nearby
devices") the first time it connects to a private address such as
`192.168.x.x`. Without it Android drops the connection. The request comes
from `LocalNetworkPlugin.java`, called from `checkServer` in the frontend.

The server allows requests from any origin, so the app's own origins
(`https://localhost` on Android, `capacitor://localhost` on iOS) need no
server change.

## What differs from the desktop app

- File links and opening files from disk need the desktop app, as in the
  browser.
- Android's back button closes the drawer, then goes back a page, then
  sends the app to the background.
- Rows in the sidebar can't be dragged on touch screens. Long-press a row
  for its menu, which has "Move to".
