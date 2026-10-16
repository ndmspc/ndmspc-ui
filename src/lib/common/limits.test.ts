import { describe, expect, it } from "vitest";

import { importBinsOf, MAX_IMPORT_BINS } from "./limits";

/** The import tab's own shape: axes picked by name, and one row per axis carrying its bins and rebin. */
const rows = [
  { axis: "Age", bins: 100, rebin: 1 },
  { axis: "Service", bins: 20, rebin: 1 },
  { axis: "Grade", bins: 500, rebin: 50 },
];

describe("what an import form would make", () => {
  it("multiplies the picked axes' bins, each after its rebin", () => {
    const one = importBinsOf({ axes: ["Age"], axesTitles: rows });
    expect(one?.value).toBe(100);
    expect(one?.over).toBe(false);
    expect(one?.message).toContain("100 of the 100000 bins allowed");
    // 100 × (500/50) = 1000: the rebin is what counts, not the raw bins.
    expect(importBinsOf({ axes: ["Age", "Grade"], axesTitles: rows })?.value).toBe(1000);
    // A rebin that does not divide is rounded up, as the importer does.
    expect(
      importBinsOf({ axes: ["Service"], axesTitles: [{ axis: "Service", bins: 21, rebin: 2 }] })
        ?.value,
    ).toBe(11);
  });

  it("is over the limit when the product is, and says what to do about it", () => {
    const picked = new Array<string>(10).fill("Age"); // 100^10: past any limit worth allowing
    const over = importBinsOf({ axes: picked, axesTitles: rows });
    expect(over?.over).toBe(true);
    expect(over?.message).toContain("Rebin an axis, choose fewer axes, or raise the limit");
  });

  it("takes the limit it is given, so the user can raise it for the dialog they are in", () => {
    // 100 × 20 = 2000: over the default of 100, and under a limit the user sets themselves.
    const form = { axes: ["Age", "Service"], axesTitles: rows };
    expect(importBinsOf(form, 100)?.over).toBe(true);
    expect(importBinsOf(form, 2000)?.over).toBe(false);
    expect(importBinsOf(form, 100000)?.message).toContain("2000 of the 100000 bins allowed");
  });

  it("holds the default when the limit it is given is not one", () => {
    // An emptied box parses to nothing: the default stands rather than passing everything.
    for (const notALimit of [Number.NaN, 0, -1]) {
      expect(importBinsOf({ axes: ["Age"], axesTitles: rows }, notALimit)?.max).toBe(
        MAX_IMPORT_BINS,
      );
    }
  });

  it("counts a picked axis with no row of its own once, and nothing when nothing is picked", () => {
    expect(importBinsOf({ axes: ["Unknown"], axesTitles: rows })?.value).toBe(1);
    expect(importBinsOf({ axes: [], axesTitles: rows })?.value).toBe(0);
    // No axes table at all is not an import form: nothing to measure (see below).
    expect(importBinsOf({ axes: ["Age"] })).toBeNull();
  });

  it("leaves a form that is not an import alone", () => {
    // The projection tab beside it: an axes table of ranges, with no `axesTitles` to measure.
    expect(importBinsOf({ axes: [{ axis: "mass", min: 0, max: 1, use: true }] })).toBeNull();
    expect(importBinsOf({})).toBeNull();
    expect(importBinsOf({ axes: "mass", axesTitles: rows })).toBeNull();
  });

  it("holds the value in one place", () => {
    expect(MAX_IMPORT_BINS).toBe(100000);
  });
});
