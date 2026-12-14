import { create } from "zustand";

/** How long an action can be undone, in milliseconds. */
export const UNDO_WINDOW_MS = 5000;

export interface UndoOffer {
  /** Says what happened, e.g. "Chat archived". */
  label: string;
  /** Reverts the action. */
  undo: () => void;
  /** Finishes the action once it can no longer be undone, e.g. a deferred
   * permanent delete. */
  commit?: () => void;
}

interface UndoEntry extends UndoOffer {
  id: number;
}

export const useUndoStore = create<{ entry: UndoEntry | null }>()(() => ({
  entry: null,
}));

let nextId = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function take(): UndoEntry | null {
  clearTimeout(timer);
  const { entry } = useUndoStore.getState();
  useUndoStore.setState({ entry: null });
  return entry;
}

/** Finishes the action on offer, if any, so it can no longer be undone. */
export function flushUndo() {
  take()?.commit?.();
}

/** Offers to undo an action for {@link UNDO_WINDOW_MS}. Only one action is
 * on offer at a time: a new offer finishes the previous one. */
export function offerUndo(offer: UndoOffer) {
  flushUndo();
  const entry = { ...offer, id: nextId++ };
  useUndoStore.setState({ entry });
  timer = setTimeout(flushUndo, UNDO_WINDOW_MS);
}

/** Reverts the action on offer, if any. */
export function undo() {
  take()?.undo();
}

// A deferred delete must not get lost when the window closes.
window.addEventListener("beforeunload", flushUndo);
