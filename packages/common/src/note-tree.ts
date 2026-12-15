import { ok } from "neverthrow";
import {
  isDescendant,
  type Note,
  type NotePartial,
  type ParentId,
  stableSortByOrderKeyFn,
} from "./note";
import { Rank } from "./rank";
import { rebalanceLayer } from "./rank-correction";
import { type DwResult, dwErr } from "./result";

/** Where a moved note lands in its new layer. */
export type LayerPlacement = "start" | "end";

/** Which side of an anchor note a reordered note lands on. */
export type RelativePlacement = "above" | "below";

/** Every note the planners need to look at, keyed by id. A missing id
 * reads as `undefined`. */
export type NoteMap = Record<string, Note>;

const notesIn = (notes: NoteMap) => Object.values(notes);

/** The untrashed notes directly under `parentId`, in sidebar order. */
export const layerOf = (
  notes: NoteMap,
  workspaceId: string,
  parentId: ParentId,
) =>
  notesIn(notes)
    .filter(
      (n) =>
        n.workspaceId === workspaceId &&
        n.parentId === parentId &&
        !n.isTrashed,
    )
    .toSorted(stableSortByOrderKeyFn());

/** The untrashed favorites of a workspace, in sidebar order. */
export const favoritesOf = (notes: NoteMap, workspaceId: string) =>
  notesIn(notes)
    .filter(
      (n) => n.workspaceId === workspaceId && n.isFavorite && !n.isTrashed,
    )
    .toSorted(stableSortByOrderKeyFn("favoriteOrderHint"));

/**
 * The order key for a note appended to the end of its layer. The result
 * sorts strictly after every sibling; input order is not assumed.
 */
export const creationRank = (siblings: Note[]) => {
  if (siblings.length === 0) return Rank.default();
  const sorted = siblings.toSorted((a, b) =>
    Rank.sorter(a.orderHint, b.orderHint),
  );
  return new Rank(sorted[sorted.length - 1].orderHint).next();
};

/** Plans moving a note to the start or end of another layer. */
export function planMove(
  notes: NoteMap,
  sourceId: string,
  destinationId: ParentId,
  placement: LayerPlacement = "end",
): DwResult<NotePartial[]> {
  const source = notes[sourceId];
  if (!source) return dwErr(`Note ${sourceId} does not exist.`);

  if (destinationId !== null && isDescendant(destinationId, sourceId, notes))
    return dwErr("Cannot move a note into its own subtree.");

  const layer = layerOf(notes, source.workspaceId, destinationId).filter(
    (n) => n.id !== sourceId,
  );
  const last =
    layer.length > 0
      ? layer[placement === "start" ? 0 : layer.length - 1]
      : null;
  const order = last ? Rank.safe(last.orderHint) : Rank.default();

  return ok([
    {
      id: sourceId,
      parentId: destinationId,
      orderHint:
        placement === "start" ? order.prev().get() : order.next().get(),
    },
  ]);
}

/** Plans placing a note right above or below another one. */
export function planReorder(
  notes: NoteMap,
  sourceId: string,
  anchorId: string,
  placement: RelativePlacement,
): DwResult<NotePartial[]> {
  if (!notes[sourceId]) return dwErr("Source note does not exist.");
  const anchor = notes[anchorId];
  if (!anchor) return dwErr("Neighboring note does not exist.");

  // the source adopts the anchor's parent; block if that parent is the
  // source itself or one of its descendants (would create a cycle)
  if (
    anchor.parentId !== null &&
    isDescendant(anchor.parentId, sourceId, notes)
  )
    return dwErr("Cannot move a note into its own subtree.");

  const siblings = layerOf(notes, anchor.workspaceId, anchor.parentId).filter(
    (n) => n.id !== sourceId,
  );
  const anchorIdx = siblings.findIndex((n) => n.id === anchorId);
  if (anchorIdx === -1) return dwErr("Neighboring note does not exist.");

  const otherIdx = anchorIdx + (placement === "above" ? -1 : 1);
  const other =
    otherIdx < 0 || otherIdx >= siblings.length ? null : siblings[otherIdx];

  // no midpoint, equivalent to moving to the layer's bounds
  if (!other)
    return planMove(
      notes,
      sourceId,
      anchor.parentId,
      placement === "above" ? "start" : "end",
    );

  // collision or corrupt keys: rebalance the layer first
  if (
    other.orderHint === anchor.orderHint ||
    !Rank.isValid(other.orderHint) ||
    !Rank.isValid(anchor.orderHint)
  ) {
    const rebalanced = rebalanceLayer(siblings);
    const result = Rank.midpoint(
      new Rank(rebalanced[anchorIdx].orderHint),
      new Rank(rebalanced[otherIdx].orderHint),
    );
    if (result.collided)
      return dwErr("Layer reconciliation is broken: please report this issue.");
    return ok([
      ...rebalanced,
      {
        id: sourceId,
        parentId: anchor.parentId,
        orderHint: result.midpoint.get(),
      },
    ]);
  }

  const result = Rank.midpoint(
    new Rank(anchor.orderHint),
    new Rank(other.orderHint),
  );
  if (result.collided)
    return dwErr("Note reordering is broken: please report this issue.");

  return ok([
    {
      id: sourceId,
      parentId: anchor.parentId,
      orderHint: result.midpoint.get(),
    },
  ]);
}

function planFavoriteAtEnd(notes: NoteMap, note: Note): NotePartial[] {
  const favorites = favoritesOf(notes, note.workspaceId).filter(
    (n) => n.id !== note.id,
  );
  const last = favorites.at(-1);
  return [
    {
      id: note.id,
      isFavorite: true,
      favoriteOrderHint: last
        ? Rank.safe(last.favoriteOrderHint).next().get()
        : Rank.default().get(),
    },
  ];
}

/** Plans favoriting a note, or moving a favorite, next to `anchorId`. With
 * no anchor the note goes to the end of the favorites. */
export function planFavoriteReorder(
  notes: NoteMap,
  noteId: string,
  anchorId?: string,
  placement: RelativePlacement = "below",
): DwResult<NotePartial[]> {
  const note = notes[noteId];
  if (!note) return dwErr("Note does not exist.");
  if (!anchorId) return ok(planFavoriteAtEnd(notes, note));

  const anchor = notes[anchorId];
  if (!anchor) return dwErr("Anchor note does not exist.");

  const favorites = favoritesOf(notes, note.workspaceId).filter(
    (n) => n.id !== noteId,
  );
  const anchorIdx = favorites.findIndex((n) => n.id === anchorId);
  const neighborIdx = anchorIdx + (placement === "below" ? 1 : -1);

  if (neighborIdx >= favorites.length)
    return ok(planFavoriteAtEnd(notes, note));

  if (neighborIdx < 0)
    return ok([
      {
        id: noteId,
        isFavorite: true,
        favoriteOrderHint: Rank.safe(anchor.favoriteOrderHint).prev().get(),
      },
    ]);

  const neighbor = favorites[neighborIdx];

  // collision case
  if (
    !Rank.isValid(neighbor.favoriteOrderHint) ||
    !Rank.isValid(anchor.favoriteOrderHint) ||
    anchor.favoriteOrderHint === neighbor.favoriteOrderHint
  ) {
    const rebalanced = rebalanceLayer(favorites, "favoriteOrderHint");
    const rank = Rank.midpoint(
      new Rank(rebalanced[anchorIdx].favoriteOrderHint),
      new Rank(rebalanced[neighborIdx].favoriteOrderHint),
    );
    if (rank.collided)
      return dwErr(
        "Favorites reconciliation is broken: please report this issue.",
      );
    return ok([
      ...rebalanced,
      { id: noteId, isFavorite: true, favoriteOrderHint: rank.midpoint.get() },
    ]);
  }

  const midpoint = Rank.midpoint(
    new Rank(neighbor.favoriteOrderHint),
    new Rank(anchor.favoriteOrderHint),
  );
  if (midpoint.collided)
    return dwErr("Favorite reordering is broken: please report this issue.");

  return ok([
    {
      id: noteId,
      favoriteOrderHint: midpoint.midpoint.get(),
      isFavorite: true,
    },
  ]);
}
