import { App } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";
import { setDrawerOpen, useLayoutStore } from "@/features/layout/layout-store";

/** Whether Darkwrite runs as the Android or iOS app. */
export const isNativeApp = () => Capacitor.isNativePlatform();

/** Relative luminance of a CSS colour such as `rgb(14, 14, 14)`. */
const luminanceOf = (color: string) => {
  const [r = 0, g = 0, b = 0] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/** Light status bar icons on dark themes, dark ones on light themes. */
const matchSystemBarsToTheme = () => {
  const background = getComputedStyle(document.body).backgroundColor;
  const style =
    luminanceOf(background) < 0.5
      ? SystemBarsStyle.Dark
      : SystemBarsStyle.Light;
  SystemBars.setStyle({ style }).catch((error: unknown) =>
    console.error("Could not style the system bars.", error),
  );
};

/** Keeps the text being typed visible once the keyboard has taken the
 * bottom of the screen. */
const revealCaret = () => {
  const node = window.getSelection()?.focusNode;
  const element = node instanceof Element ? node : node?.parentElement;
  element?.scrollIntoView({ block: "nearest" });
};

/** Android's back button closes the drawer, then walks back through the
 * pages, then puts the app in the background. */
const handleBackButton = ({ canGoBack }: { canGoBack: boolean }) => {
  if (useLayoutStore.getState().isDrawerOpen) setDrawerOpen(false);
  else if (canGoBack) window.history.back();
  else App.minimizeApp();
};

/** Hooks the web app up to the phone it runs on. Does nothing in a browser
 * or the desktop app. */
export function setupNativeApp() {
  if (!isNativeApp()) return;
  document.documentElement.classList.add("native-app");

  App.addListener("backButton", handleBackButton);
  Keyboard.addListener("keyboardDidShow", revealCaret);

  // themes are applied as styles and classes on <html>
  matchSystemBarsToTheme();
  new MutationObserver(matchSystemBarsToTheme).observe(
    document.documentElement,
    { attributes: true, attributeFilter: ["class", "style"] },
  );
}
