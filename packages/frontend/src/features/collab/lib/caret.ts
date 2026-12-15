import type { DecorationAttrs } from "@tiptap/pm/view";

/** Another app's identity, as it arrives in awareness. Untrusted. */
export interface RemoteUser {
  name?: unknown;
  color?: unknown;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const FALLBACK_COLOR = "#8b8b8b";

/** A color from another app, if it is a plain hex color. Anything else could
 * smuggle CSS into the style attribute. */
export const safeColor = (color: unknown) =>
  typeof color === "string" && HEX_COLOR.test(color) ? color : FALLBACK_COLOR;

export const safeName = (name: unknown) =>
  typeof name === "string" && name.trim() !== "" ? name.slice(0, 40) : "?";

/** A colored caret with the person's name on a tag above it. */
export function renderCaret(user: RemoteUser) {
  const color = safeColor(user.color);
  const caret = document.createElement("span");
  caret.classList.add("collaboration-carets__caret");
  caret.style.borderColor = color;
  const label = document.createElement("div");
  label.classList.add("collaboration-carets__label");
  label.style.backgroundColor = color;
  label.textContent = safeName(user.name);
  caret.append(label);
  return caret;
}

/** Tints another person's selection with their color. */
export const renderSelection = (user: RemoteUser): DecorationAttrs => ({
  style: `background-color: ${safeColor(user.color)}33`,
  class: "collaboration-carets__selection",
});
