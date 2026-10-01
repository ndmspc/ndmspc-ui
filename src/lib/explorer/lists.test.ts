import { describe, expect, it } from "vitest";

import { addItem, isList, itemTypeOf, removeItem, setItem, toList } from "./lists";

describe("reading a list value", () => {
  it("reads a value as the element type says", () => {
    expect(toList([1, 2, 3], "integer")).toEqual([1, 2, 3]);
    expect(toList(["1", "2"], "integer")).toEqual([1, 2]);
    expect(toList(["a", "b"], "string")).toEqual(["a", "b"]);
    expect(toList([2, "a"], "number")).toEqual([2, 0]);
  });

  it("is no list at all when the value is not an array", () => {
    expect(toList(undefined, "string")).toEqual([]);
    expect(toList("point", "string")).toEqual([]);
  });
});

describe("editing a list", () => {
  it("adds an entry of the right kind, and drops one", () => {
    expect(addItem(["a"], "string")).toEqual(["a", ""]);
    expect(addItem([1], "integer")).toEqual([1, 0]);
    expect(removeItem(["a", "b"], 0)).toEqual(["b"]);
  });

  it("sets one entry, an unreadable number reading as zero", () => {
    expect(setItem([1, 2], 1, "7", "integer")).toEqual([1, 7]);
    expect(setItem([1, 2], 0, "", "number")).toEqual([0, 2]);
    expect(setItem(["a", "b"], 1, "c", "string")).toEqual(["a", "c"]);
  });
});

describe("knowing a list from other arrays", () => {
  it("takes the element type from the schema", () => {
    expect(isList({ type: "array", items: { type: "integer" } })).toBe(true);
    expect(isList({ type: "array", items: { enum: ["a"] } })).toBe(true);
    expect(isList({ type: "array", items: { type: "array" } })).toBe(false);
    expect(isList({ type: "string" })).toBe(false);
    expect(itemTypeOf({ type: "array", items: { type: "integer" } })).toBe("integer");
    expect(itemTypeOf({ type: "array" })).toBe("string");
  });
});
