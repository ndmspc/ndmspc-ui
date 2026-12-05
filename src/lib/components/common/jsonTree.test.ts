import { describe, expect, it } from "vitest";

import { INITIAL_OPEN_DEPTH, branchPaths, isBranchValue } from "./jsonTreeUtils";

describe("branchPaths", () => {
  it("lists every expandable path with its depth, root first", () => {
    expect(branchPaths({ a: { b: 1 }, c: [1, { d: 2 }] })).toEqual([
      { path: "", depth: 0 },
      { path: "a", depth: 1 },
      { path: "c", depth: 1 },
      { path: "c.1", depth: 2 },
    ]);
  });

  it("answers nothing for a value with nothing to open", () => {
    expect(branchPaths(42)).toEqual([]);
    expect(branchPaths("text")).toEqual([]);
    expect(branchPaths(null)).toEqual([]);
  });
});

describe("isBranchValue", () => {
  it("is true for objects and arrays only", () => {
    expect(isBranchValue({})).toBe(true);
    expect(isBranchValue([])).toBe(true);
    expect(isBranchValue("x")).toBe(false);
    expect(isBranchValue(null)).toBe(false);
    expect(isBranchValue(3)).toBe(false);
  });
});

describe("INITIAL_OPEN_DEPTH", () => {
  it("opens the first two levels by itself", () => {
    expect(INITIAL_OPEN_DEPTH).toBe(2);
  });
});
