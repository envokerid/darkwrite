import type * as React from "react";
import { useCallback, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { hotkeyLabel, useHotkey } from "./use-hotkey";

export type OynaButtonVariant =
  | "primary"
  | "secondary"
  | "soft"
  | "danger"
  | "ghost"
  | "link";
export type OynaButtonSize = "sm" | "md" | "lg";
export type OynaButtonShape = "rounded" | "pill";

export interface OynaButtonStyle {
  /** Visual weight. Use `primary` once per screen. */
  variant?: OynaButtonVariant;
  size?: OynaButtonSize;
  /** Defaults to `pill`, the app-wide button shape. */
  shape?: OynaButtonShape;
  /** A square (or round, with `pill`) button holding only an icon. */
  icon?: boolean;
}

/**
 * Class names for the Oyna button look. Use this to style elements that
 * can't be an `OynaButton`, such as Radix `AlertDialogAction`.
 */
export function oynaButtonClassName({
  variant = "secondary",
  size = "md",
  shape = "pill",
  icon,
}: OynaButtonStyle = {}): string {
  return cn(
    "o-button",
    `o-button--${variant}`,
    `o-button--${size}`,
    shape === "pill" && "o-button--pill",
    icon && "o-button--icon",
  );
}

export interface OynaButtonProps
  extends React.ComponentProps<"button">,
    OynaButtonStyle {
  /**
   * Physical key (`KeyboardEvent.code`, e.g. `Enter`, `KeyR`) that clicks
   * the button. Shown inside it.
   */
  hotkey?: string;
  /** Text shown for the key; by default made from `hotkey`. */
  hotkeyLabel?: string;
  /** Shows a spinner and ignores clicks and the hotkey. */
  loading?: boolean;
}

function Spinner() {
  return (
    <span className="o-spinner" role="status" aria-label="Loading">
      <span className="o-spinner__dot" />
      <span className="o-spinner__dot" />
      <span className="o-spinner__dot" />
    </span>
  );
}

/**
 * An action button. One `primary` per screen is the main thing; the rest
 * stay quiet. Its look lives in `oyna-button.css` (loaded by globals.css).
 */
export function OynaButton({
  variant,
  size,
  shape,
  icon,
  hotkey,
  hotkeyLabel: keyLabel,
  disabled,
  loading,
  type = "button",
  className,
  children,
  ref,
  ...rest
}: OynaButtonProps) {
  const own = useRef<HTMLButtonElement | null>(null);
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      own.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // a short brightening, so a key press shows on the button it belongs to
  const [flashing, setFlashing] = useState(false);
  useHotkey(
    hotkey,
    () => {
      setFlashing(true);
      setTimeout(() => setFlashing(false), 140);
      own.current?.click();
    },
    { enabled: !disabled && !loading },
  );

  const keyText = hotkey ? (keyLabel ?? hotkeyLabel(hotkey)) : undefined;

  return (
    <button
      ref={setRef}
      type={type}
      data-slot="button"
      className={cn(
        oynaButtonClassName({ variant, size, shape, icon }),
        flashing && "o-button--flash",
        loading && "o-button--loading",
        className,
      )}
      disabled={disabled}
      aria-keyshortcuts={hotkey?.replace(/^(Key|Digit)/, "")}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
      {keyText && <kbd className="o-button__key">{keyText}</kbd>}
    </button>
  );
}
