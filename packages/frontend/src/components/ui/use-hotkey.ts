import { useEffect, useRef } from "react";

const NON_TEXT_INPUTS = [
  "checkbox",
  "radio",
  "range",
  "button",
  "submit",
  "reset",
  "color",
  "file",
  "image",
];

/** Typing into this element must not fire hotkeys. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUTS.includes(target.type);
  }
  return (
    target.isContentEditable || ["TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

/** Keys a focused control already uses, like arrows on a slider. */
function usedByControl(code: string, target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement &&
    (code === "Space" ||
      code.startsWith("Arrow") ||
      ["Home", "End", "PageUp", "PageDown"].includes(code))
  );
}

/** Enter and Space already click a focused button or link. */
function activatesTarget(code: string, target: EventTarget | null): boolean {
  return (
    (code === "Enter" || code === "Space") &&
    target instanceof Element &&
    !!target.closest('button, a[href], summary, [role="button"]')
  );
}

const KEY_LABELS: Record<string, string> = {
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Backspace: "⌫",
  Slash: "/",
  Backslash: "\\",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  BracketLeft: "[",
  BracketRight: "]",
  Minus: "-",
  Equal: "=",
};

/** Short text for a `KeyboardEvent.code`, e.g. `KeyR` → `R`. */
export function hotkeyLabel(code: string): string {
  return KEY_LABELS[code] ?? code.replace(/^(Key|Digit|Numpad)(?=.)/, "");
}

/**
 * Calls `handler` when the physical key `code` is pressed without
 * modifiers, unless the user is typing or the key belongs to the focused
 * control.
 */
export function useHotkey(
  code: string | undefined,
  handler: (event: KeyboardEvent) => void,
  options: { enabled?: boolean } = {},
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const enabledRef = useRef(options.enabled);
  enabledRef.current = options.enabled;

  useEffect(() => {
    if (!code) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (enabledRef.current === false) return;
      const pressed = event.code === "NumpadEnter" ? "Enter" : event.code;
      if (pressed !== code || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;
      if (usedByControl(pressed, event.target)) return;
      if (activatesTarget(pressed, event.target)) return;
      event.preventDefault();
      handlerRef.current(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [code]);
}
