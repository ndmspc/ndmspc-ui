import { describe, expect, it } from "vitest";

import {
  addItem,
  addLevel,
  clampLevels,
  freeIndex,
  isLevels,
  LEVELS_UNSET,
  levelsOrderOf,
  maxItemsFor,
  removeItem,
  removeLevel,
  setItem,
  toBin,
  toLevels,
  toRow,
  withoutTaken,
} from "./levels";

describe("reading a levels value", () => {
  it("keeps only what the editor would have made", () => {
    expect(toLevels([[0], [1, 2]])).toEqual([[0], [1, 2]]);
    // Absent items go, and a level left with nothing goes with them.
    expect(toLevels([[0, null], [], [1, undefined]])).toEqual([[0], [1]]);
    // Anything that is not an array of arrays is no levels at all.
    expect(toLevels("[[0]]")).toEqual([]);
    expect(toLevels([0, 1])).toEqual([]);
    expect(toLevels(undefined)).toEqual([]);
  });

  it("reads a bin as an integer, and an unreadable one as zero", () => {
    expect(toBin("2")).toBe(2);
    expect(toBin(2.7)).toBe(2);
    expect(toBin("")).toBe(0);
    expect(toBin("phi")).toBe(0);
  });
});

describe("editing levels", () => {
  it("adds a level with one bin in it, and drops one again", () => {
    expect(addLevel([[0]])).toEqual([[0], [0]]);
    expect(removeLevel([[0], [1, 2]], 0)).toEqual([[1, 2]]);
  });

  it("adds and removes bins, bounded by what the level may hold", () => {
    expect(addItem([[0]], 0, 3)).toEqual([[0, 0]]);
    expect(addItem([[0, 0, 0]], 0, 3)).toEqual([[0, 0, 0]]);
    expect(addItem([[0]], 5)).toEqual([[0]]);
    expect(removeItem([[0, 1, 2]], 0, 1)).toEqual([[0, 2]]);
    // A level whose last bin goes leaves no level at all, the way the legacy's cleaning left it.
    expect(removeItem([[7]], 0, 0)).toEqual([]);
  });

  it("sets one bin without disturbing the rest", () => {
    expect(setItem([[0], [1, 2]], 1, 0, "9")).toEqual([[0], [9, 2]]);
    expect(setItem([[0]], 0, 0, "")).toEqual([[0]]);
  });

  it("takes the bound from the schema, integers aside", () => {
    expect(
      maxItemsFor({ type: "array", items: { type: "array", items: { type: "integer" } } }),
    ).toBe(3);
    expect(
      maxItemsFor({ type: "array", items: { type: "array", items: { type: "string" } } }),
    ).toBe(10);
  });

  it("knows levels from every other array", () => {
    expect(isLevels({ type: "array", items: { type: "array", items: { type: "integer" } } })).toBe(
      true,
    );
    expect(isLevels({ type: "array", items: { enum: ["a", "b"] } })).toBe(false);
    expect(isLevels({ type: "string" })).toBe(false);
  });
});

describe("levels whose axes are unique", () => {
  it("adds a level on the value it is given — or on nothing chosen", () => {
    expect(addLevel([[0]])).toEqual([[0], [0]]);
    expect(addLevel([[0]], 4)).toEqual([[0], [4]]);
    // A row with nothing chosen keeps its place (it is marked, not dropped) until an axis is picked.
    expect(addLevel([[0]], LEVELS_UNSET)).toEqual([[0], [LEVELS_UNSET]]);
    expect(toLevels([[0], [LEVELS_UNSET]])).toEqual([[0], [LEVELS_UNSET]]);
  });

  it("adds a bin on the value it is given", () => {
    expect(addItem([[0]], 0, 3, 4)).toEqual([[0, 4]]);
    // The bound still holds.
    expect(addItem([[0, 1, 2]], 0, 3, 4)).toEqual([[0, 1, 2]]);
  });

  it("takes a taken index off the rows that did not take it", () => {
    // A row left with nothing goes, as the editor's own cleaning does.
    expect(withoutTaken([[0, 1], [2]], 0, [2])).toEqual([[0, 1]]);
    // The row that took it keeps it.
    expect(withoutTaken([[0, 1], [2]], 1, [2])).toEqual([[0, 1], [2]]);
    // Rows are left as they are where nothing of theirs was taken.
    expect(withoutTaken([[0], [1]], 0, [1])).toEqual([[0]]);
  });

  it("offers the first index nothing holds yet", () => {
    expect(freeIndex([[0], [1]])).toBe(2);
    expect(freeIndex([[0, 2], [1]])).toBe(3);
    expect(freeIndex([])).toBe(0);
  });
});

describe("levels against the axes the object has", () => {
  it("drops an index past the last axis", () => {
    // A step carried from a two-axis file onto a one-axis one: the second axis is not there to project on.
    expect(clampLevels([[0, 1]], 1, 10)).toEqual([[0]]);
    expect(clampLevels([[0, 3]], 2, 10)).toEqual([[0]]);
  });

  it("drops a level left with nothing, and keeps the rows that still name an axis", () => {
    expect(clampLevels([[1], [0, 1]], 1, 10)).toEqual([[0]]);
    expect(clampLevels([], 1, 10)).toEqual([]);
  });

  it("cuts a level to what it may hold", () => {
    expect(clampLevels([[0, 1, 2]], 3, 2)).toEqual([[0, 1]]);
  });

  it("leaves the levels alone when it does not know the axes", () => {
    // No axis names published: nothing says which indices exist, so nothing is guessed away.
    expect(clampLevels([[0, 9]], 0, 10)).toEqual([[0, 9]]);
  });
});

describe("the order a row's bins read in", () => {
  it("reads the order the property asks for, list order by default", () => {
    expect(levelsOrderOf({ order: "pick" })).toBe("pick");
    expect(levelsOrderOf({ order: "list" })).toBe("list");
    // A property saying nothing keeps the order the editor has always sent.
    expect(levelsOrderOf({})).toBe("list");
    expect(levelsOrderOf({ order: "whatever" })).toBe("list");
  });

  it("sorts a picked row into list order by default", () => {
    expect(toRow(["1", "0", "2"], "list", 3)).toEqual([0, 1, 2]);
    expect(toRow([2, 1, 0], "list", 10)).toEqual([0, 1, 2]);
  });

  it("keeps the order the bins were picked in when the property asks for it", () => {
    // What a projection reads: `[[0, 1, 2]]` picked as 1, 0, 2 is sent as `[[1, 0, 2]]`.
    expect(toRow(["1", "0", "2"], "pick", 3)).toEqual([1, 0, 2]);
    expect(toRow([2, 0, 1], "pick", 10)).toEqual([2, 0, 1]);
  });

  it("still bounds the row to what the level may hold, in either order", () => {
    expect(toRow([2, 0, 1], "list", 2)).toEqual([0, 1]);
    expect(toRow([2, 0, 1], "pick", 2)).toEqual([2, 0]);
  });
});
