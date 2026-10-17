import { describe, expect, it } from "vitest";

import { getTourFormValues, needsMet, needsOf, setTourFormValues, subscribeTourForm } from "./form";

const FOUR = { field: "axes", equals: ["Service", "Children", "Grade", "Step"] };

describe("what a step requires of a form", () => {
  it("holds when the field names exactly the listed values, in any order", () => {
    const form = { axes: ["Step", "Service", "Grade", "Children"] };
    expect(needsMet(FOUR, form)).toBe(true);
    // A list that is the same set is the same answer: a picker's order is its own.
    expect(needsMet(FOUR, { axes: ["Service", "Children", "Grade", "Step"] })).toBe(true);
  });

  it("does not hold for a different set — one missing, one extra, or nothing picked", () => {
    expect(needsMet(FOUR, { axes: ["Service", "Children", "Grade"] })).toBe(false);
    expect(needsMet(FOUR, { axes: ["Service", "Children", "Grade", "Step", "Age"] })).toBe(false);
    expect(needsMet(FOUR, { axes: ["Service", "Children", "Grade", "Age"] })).toBe(false);
    expect(needsMet(FOUR, { axes: [] })).toBe(false);
    // A field that is not there, or not a list of names, never matches.
    expect(needsMet(FOUR, {})).toBe(false);
    expect(needsMet(FOUR, { axes: "Service" })).toBe(false);
    expect(needsMet(FOUR, { axes: [1, 2, 3, 4] })).toBe(false);
  });

  it("holds for any form when the step asks nothing of it", () => {
    expect(needsMet(undefined, {})).toBe(true);
    expect(needsMet(undefined, { axes: ["Service"] })).toBe(true);
  });

  it("reads a declared requirement, and ignores one that is not one", () => {
    expect(needsOf({ field: "axes", equals: ["Service", "Step"] })).toEqual({
      field: "axes",
      equals: ["Service", "Step"],
    });
    expect(needsOf({ field: "axes" })).toBeUndefined();
    expect(needsOf({ equals: ["a"] })).toBeUndefined();
    expect(needsOf({ field: "", equals: ["a"] })).toBeUndefined();
    expect(needsOf({ field: "axes", equals: [] })).toBeUndefined();
    expect(needsOf("axes")).toBeUndefined();
    expect(needsOf(null)).toBeUndefined();
  });
});

describe("the form a dialog publishes", () => {
  it("is what it was last given, and reads as empty when the dialog closes", () => {
    setTourFormValues({ axes: ["Age"] });
    expect(getTourFormValues()).toEqual({ axes: ["Age"] });
    setTourFormValues(null);
    expect(getTourFormValues()).toEqual({});
  });

  it("tells a subscriber when it changes", () => {
    let told = 0;
    const unsubscribe = subscribeTourForm(() => {
      told += 1;
    });
    setTourFormValues({ axes: ["Age"] });
    setTourFormValues({ axes: ["Age", "Service"] });
    unsubscribe();
    setTourFormValues(null);
    expect(told).toBe(2);
  });
});
