// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushUndo,
  offerUndo,
  UNDO_WINDOW_MS,
  undo,
  useUndoStore,
} from "./undo-store";

describe("undo store", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    flushUndo();
    vi.useRealTimers();
  });

  it("finishes a deferred action once the undo window closes", () => {
    const commit = vi.fn();
    const revert = vi.fn();
    offerUndo({ label: "Deleted", undo: revert, commit });

    vi.advanceTimersByTime(UNDO_WINDOW_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(commit).toHaveBeenCalledOnce();
    expect(revert).not.toHaveBeenCalled();
    expect(useUndoStore.getState().entry).toBeNull();
  });

  it("never finishes an action that was undone", () => {
    const commit = vi.fn();
    const revert = vi.fn();
    offerUndo({ label: "Deleted", undo: revert, commit });

    undo();
    vi.advanceTimersByTime(UNDO_WINDOW_MS);

    expect(revert).toHaveBeenCalledOnce();
    expect(commit).not.toHaveBeenCalled();
  });

  it("finishes the previous action when a new one is offered", () => {
    const first = vi.fn();
    const second = vi.fn();
    offerUndo({ label: "First", undo: vi.fn(), commit: first });
    offerUndo({ label: "Second", undo: vi.fn(), commit: second });

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(useUndoStore.getState().entry?.label).toBe("Second");
  });
});
