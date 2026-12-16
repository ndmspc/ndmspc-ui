import { describe, expect, it } from "vitest";

import {
  addItem,
  addLevel,
  binsOf,
  clampLevels,
  freeIndex,
  isLevels,
  isRowObject,
  LEVELS_UNSET,
  levelsOrderOf,
  maxItemsFor,
  removeItem,
  removeLevel,
  rowExtra,
  rowIsChanged,
  rowMenuOf,
  setItem,
  toBin,
  toLevels,
  toRow,
  unavailableChoices,
  withRowExtra,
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

  it("keeps a row nothing is chosen for yet, so the + of a non-unique field adds one", () => {
    // A projection's rows are not unique, so a new row starts on the not-chosen marker rather than a real
    // index. Clamping it away deleted the row the user had just asked for, and the `+` looked broken.
    expect(clampLevels([[LEVELS_UNSET]], 3, 3)).toEqual([[LEVELS_UNSET]]);
    expect(clampLevels([[0], [LEVELS_UNSET]], 3, 3)).toEqual([[0], [LEVELS_UNSET]]);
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

/** A property that lets each row carry a selection beside its bins, the way a projection keeps statistics. */
const WITH_MENU = {
  type: "array",
  items: { type: "array", items: { type: "integer" } },
  axisLabels: ["Farm", "Site"],
  rowMenu: {
    key: "stats",
    binsKey: "bins",
    title: "Statistics",
    description: "What each bin keeps.",
    items: { type: "string", enum: ["entries", "mean", "stddev"] },
    needsBins: { items: ["mean", "stddev"], minItems: 2 },
    default: ["entries"],
  },
};

describe("a levels row that carries more than its bins", () => {
  it("reads a row object back from its bins, keeping what it carries", () => {
    const levels = toLevels([{ bins: [0], stats: ["mean"] }]);
    expect(levels).toEqual([{ bins: [0], stats: ["mean"] }]);
    expect(binsOf(levels[0])).toEqual([0]);
    expect(isRowObject(levels[0])).toBe(true);
  });

  it("reads a plain array row exactly as before", () => {
    // The backward-compatibility pin: every existing caller sees the shape it always did.
    expect(toLevels([[0], [1, 2]])).toEqual([[0], [1, 2]]);
    expect(isRowObject(toLevels([[0]])[0])).toBe(false);
    expect(binsOf(toLevels([[0]])[0])).toEqual([0]);
  });

  it("applies the editors that edit bins to an object row without losing the selection", () => {
    const levels = toLevels([{ bins: [0], stats: ["mean"] }]);
    expect(setItem(levels, 0, 0, 1)).toEqual([{ bins: [1], stats: ["mean"] }]);
    expect(addItem(levels, 0, 3, 1)).toEqual([{ bins: [0, 1], stats: ["mean"] }]);
    expect(removeItem(levels, 0, 0)).toEqual([]);
  });

  it("clamps an out-of-enum statistic but keeps the ones the menu still offers", () => {
    const levels = toLevels([{ bins: [0], stats: ["mean", "vanished"] }]);
    expect(clampLevels(levels, 2, 3, WITH_MENU)).toEqual([{ bins: [0], stats: ["mean"] }]);
  });

  it("settles a row back to the plain array when its selection returns to the default", () => {
    const levels = toLevels([[0]]);
    const changed = withRowExtra(rowMenuOf(WITH_MENU)!, levels, 0, ["mean"]);
    expect(changed).toEqual([{ bins: [0], stats: ["mean"] }]);
    const back = withRowExtra(rowMenuOf(WITH_MENU)!, changed, 0, ["entries"]);
    // Nobody's change survives, so the row is written the way it always was.
    expect(back).toEqual([[0]]);
  });

  it("reports what a row carries and whether that is still the default", () => {
    const menu = rowMenuOf(WITH_MENU)!;
    expect(rowExtra(menu, [0])).toEqual(["entries"]);
    expect(rowIsChanged(menu, [0])).toBe(false);
    expect(rowExtra(menu, { bins: [0], stats: ["mean"] })).toEqual(["mean"]);
    expect(rowIsChanged(menu, { bins: [0], stats: ["mean"] })).toBe(true);
  });

  it("takes the unavailable choices from the property's own words", () => {
    const menu = rowMenuOf(WITH_MENU)!;
    // One bin: the moments need two, so the property says they are unavailable.
    expect(unavailableChoices(menu, 1)).toEqual(["mean", "stddev"]);
    expect(unavailableChoices(menu, 2)).toEqual([]);
    // A property that names none greys nothing.
    expect(unavailableChoices(rowMenuOf({ rowMenu: { key: "s" } })!, 0)).toEqual([]);
  });

  it("is no menu at all when the property declares none", () => {
    expect(rowMenuOf({ type: "array", items: { type: "array" } })).toBeUndefined();
  });
});
