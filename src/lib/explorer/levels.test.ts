import { describe, expect, it } from "vitest";

import {
  addItem,
  addLevel,
  isLevels,
  maxItemsFor,
  removeItem,
  removeLevel,
  setItem,
  toBin,
  toLevels,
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
