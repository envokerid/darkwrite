/** Colours for the live caret and avatar. Each reads on light and dark
 * themes alike. */
export const PRESENCE_COLORS = [
  "#e8590c",
  "#2f6fed",
  "#2b8a3e",
  "#c2255c",
  "#7048e8",
  "#0c8599",
  "#e67700",
  "#5c7cfa",
] as const;

export const randomPresenceColor = () =>
  PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)];
