import { describe, expect, it } from "vitest";

import { failureOf, macroOf } from "./reply";

describe("failureOf", () => {
  it("reads a bare error", () => {
    expect(failureOf({ error: "no file open" })).toBe("no file open");
  });

  it("reads a failure result and its code", () => {
    expect(failureOf({ result: "failure", code: "missing_prerequisite" })).toBe(
      "missing_prerequisite",
    );
  });

  it("falls back to a generic reason when a failure names no code", () => {
    expect(failureOf({ result: "failure" })).toBe("The room refused the request");
  });

  it("is empty for a clean payload or a non-object", () => {
    expect(failureOf({ combination: { path: ["i1"] } })).toBe("");
    expect(failureOf(null)).toBe("");
    expect(failureOf("ok")).toBe("");
  });
});

describe("reading a previewed macro", () => {
  it("is the text a preview came back with", () => {
    expect(macroOf({ result: "success", macro: "auto * ngnt = Import(…);" })).toBe(
      "auto * ngnt = Import(…);",
    );
  });

  it("is empty when the preview failed, named none, or named something that is not text", () => {
    // Nothing is being run yet, so a preview that did not come back is not a failure to report: the dialog
    // simply shows none.
    expect(macroOf({ error: "no file open" })).toBe("");
    expect(macroOf({ result: "success" })).toBe("");
    expect(macroOf({ macro: 7 })).toBe("");
    expect(macroOf(null)).toBe("");
    expect(macroOf("auto * x = 1;")).toBe("");
  });
});
