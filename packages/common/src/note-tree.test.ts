import { describe, expect, it } from "vitest";
import type { Note } from "./note";
import { type NoteMap, planFavoriteReorder, planMove } from "./note-tree";
import { Rank } from "./rank";

const note = (over: Partial<Note>): Note => ({
  id: crypto.randomUUID(),
  title: "",
  icon: null,
  parentId: null,
  workspaceId: "ws",
  orderHint: Rank.default().get(),
  favoriteOrderHint: "",
  isFavorite: false,
  isTrashed: false,
  trashedAt: null,
  createdAt: new Date().toISOString(),
  modifiedAt: new Date().toISOString(),
  properties: {},
  propertyOrder: [],
  ...over,
});

const mapOf = (...notes: Note[]): NoteMap =>
  Object.fromEntries(notes.map((n) => [n.id, n]));

describe("planMove", () => {
  it("refuses to move a note into its own subtree", () => {
    const notes = mapOf(
      note({ id: "P" }),
      note({ id: "C", parentId: "P" }),
      note({ id: "G", parentId: "C" }),
    );

    expect(planMove(notes, "P", "G").isErr()).toBe(true);
  });

  it("ignores trashed siblings when placing at the end", () => {
    const live = note({ id: "a", parentId: "D", orderHint: "a1" });
    const trashed = note({
      id: "t",
      parentId: "D",
      orderHint: "a9",
      isTrashed: true,
    });
    const notes = mapOf(live, trashed, note({ id: "src" }));

    const [patch] = planMove(notes, "src", "D")._unsafeUnwrap();

    expect(patch.orderHint).toBe(new Rank("a1").next().get());
  });
});

describe("planFavoriteReorder", () => {
  it("patches the mover once when rebalancing colliding favorites", () => {
    const notes = mapOf(
      note({ id: "fa", isFavorite: true, favoriteOrderHint: "a5" }),
      note({ id: "fb", isFavorite: true, favoriteOrderHint: "a5" }),
      note({ id: "src", isFavorite: true, favoriteOrderHint: "a1" }),
    );

    const patches = planFavoriteReorder(
      notes,
      "src",
      "fa",
      "below",
    )._unsafeUnwrap();

    expect(patches.filter((p) => p.id === "src")).toHaveLength(1);
    const keys = patches.map((p) => p.favoriteOrderHint ?? "");
    expect(new Set(keys).size).toBe(keys.length);
  });
});
