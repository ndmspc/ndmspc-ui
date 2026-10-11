import { afterEach, describe, expect, it, vi } from "vitest";

import {
  USER_NOT_ALLOWED_CODE,
  accessDeniedOf,
  clearAccessDenied,
  getAccessDenied,
  showAccessDenied,
  subscribeAccessDenied,
} from "./accessDenied";

afterEach(() => clearAccessDenied());

describe("accessDenied store", () => {
  it("blocks with a message and clears again", () => {
    expect(getAccessDenied()).toBeNull();

    showAccessDenied("Request access via email (martin.vala@cern.ch)");
    expect(getAccessDenied()?.message).toBe("Request access via email (martin.vala@cern.ch)");

    clearAccessDenied();
    expect(getAccessDenied()).toBeNull();
  });

  it("notifies subscribers but not for the same message twice", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAccessDenied(listener);

    showAccessDenied("nope");
    const seen = listener.mock.calls.length;
    // The same message again is the same state: no re-render.
    showAccessDenied("nope");
    expect(listener.mock.calls.length).toBe(seen);

    showAccessDenied("other");
    expect(listener.mock.calls.length).toBeGreaterThan(seen);

    unsubscribe();
  });

  it("falls back to a generic sentence for an empty message", () => {
    showAccessDenied("");
    expect(getAccessDenied()?.message).not.toBe("");
  });
});

describe("accessDeniedOf", () => {
  it("reads the /api refusal envelope", () => {
    expect(
      accessDeniedOf({ result: "failure", code: USER_NOT_ALLOWED_CODE, error: "ask an admin" }),
    ).toBe("ask an admin");
  });

  it("reads the websocket refusal payload", () => {
    expect(accessDeniedOf({ code: USER_NOT_ALLOWED_CODE, message: "ask an admin" })).toBe(
      "ask an admin",
    );
  });

  it("is null for any other code or a non-object", () => {
    expect(accessDeniedOf({ code: "read_only", error: "x" })).toBeNull();
    expect(accessDeniedOf({ result: "success" })).toBeNull();
    expect(accessDeniedOf(null)).toBeNull();
    expect(accessDeniedOf("nope")).toBeNull();
  });
});
