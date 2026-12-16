import { useSyncExternalStore } from "react";

/** Below this width the sidebar turns into a drawer over the content. */
const COMPACT_QUERY = "(max-width: 767px)";

const query = () => window.matchMedia?.(COMPACT_QUERY);

const subscribe = (onChange: () => void) => {
  const list = query();
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
};

/** Whether the window is phone-sized. */
export const isCompactScreen = () => query()?.matches ?? false;

/** Follows {@link isCompactScreen} as the window resizes or rotates. */
export const useIsCompact = () =>
  useSyncExternalStore(subscribe, isCompactScreen);
