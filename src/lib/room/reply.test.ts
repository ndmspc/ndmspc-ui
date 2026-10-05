import { describe, expect, it } from "vitest";

import { failureOf } from "./reply";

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
