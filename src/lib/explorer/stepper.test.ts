import { describe, expect, it } from "vitest";

import { stepForValue } from "./stepper";

describe("a number's stepper increment", () => {
  it("steps by the value's last decimal place", () => {
    expect(stepForValue(0.97)).toBeCloseTo(0.01);
    expect(stepForValue(1.1)).toBeCloseTo(0.1);
    expect(stepForValue(0.5)).toBeCloseTo(0.1);
    expect(stepForValue(-0.85)).toBeCloseTo(0.01);
    expect(stepForValue(1.05)).toBeCloseTo(0.01);
    // Trailing zeros are not a place of their own: 2.50 reads as 2.5.
    expect(stepForValue("2.50")).toBeCloseTo(0.1);
  });

  it("steps a whole number by its last significant digit, not by one", () => {
    expect(stepForValue(20)).toBe(10);
    expect(stepForValue(130)).toBe(10);
    expect(stepForValue(100)).toBe(100);
    expect(stepForValue(1000)).toBe(1000);
    expect(stepForValue(5)).toBe(1);
  });

  it("falls back to one when there is no value to read", () => {
    expect(stepForValue(0)).toBe(1);
    expect(stepForValue(undefined)).toBe(1);
    expect(stepForValue("nonsense")).toBe(1);
  });
});
