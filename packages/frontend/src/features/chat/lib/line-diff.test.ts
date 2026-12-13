import { changedHunks, lineDiff } from "./line-diff";

describe("lineDiff", () => {
  it("marks changed lines and keeps shared ones", () => {
    expect(lineDiff("a\nb\nc", "a\nB\nc\nd")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "B" },
      { kind: "same", text: "c" },
      { kind: "added", text: "d" },
    ]);
  });

  it("treats a missing old text as a new file", () => {
    expect(lineDiff("", "x\ny")).toEqual([
      { kind: "added", text: "x" },
      { kind: "added", text: "y" },
    ]);
  });
});

describe("changedHunks", () => {
  it("keeps context around changes and splits distant ones", () => {
    const old = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].join("\n");
    const next = ["1", "X", "3", "4", "5", "6", "7", "8", "Y"].join("\n");
    const hunks = changedHunks(lineDiff(old, next), 1);
    expect(hunks.map((h) => h.map((l) => l.text))).toEqual([
      ["1", "2", "X", "3"],
      ["8", "9", "Y"],
    ]);
  });
});
