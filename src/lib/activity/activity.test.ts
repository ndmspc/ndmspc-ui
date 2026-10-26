import { describe, expect, it, vi } from "vitest";

import { beginActivity, endAllActivity, getActivityState, subscribeActivity } from "./activity";

describe("activity store", () => {
  it("registers an operation and removes it when ended", () => {
    const before = getActivityState().operations.length;
    const handle = beginActivity({ label: "Running reshape", detail: "ngnt_reshape" });

    const during = getActivityState();
    expect(during.operations).toHaveLength(before + 1);
    expect(during.active?.label).toBe("Running reshape");
    expect(during.active?.detail).toBe("ngnt_reshape");

    handle.end();
    expect(getActivityState().operations).toHaveLength(before);
  });

  it("keeps the oldest operation active while others stack", () => {
    const first = beginActivity({ label: "first" });
    const second = beginActivity({ label: "second" });

    expect(getActivityState().active?.id).toBe(first.id);
    first.end();
    expect(getActivityState().active?.id).toBe(second.id);
    second.end();
  });

  it("updates the label in place and notifies listeners", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActivity(listener);

    const handle = beginActivity({ label: "Running map" });
    const seen = listener.mock.calls.length;
    handle.update({ label: "Running map (2)" });

    expect(getActivityState().active?.label).toBe("Running map (2)");
    expect(listener.mock.calls.length).toBeGreaterThan(seen);

    unsubscribe();
    handle.end();
  });

  it("is a no-op to end twice", () => {
    const handle = beginActivity({ label: "once" });
    handle.end();
    expect(() => handle.end()).not.toThrow();
    expect(getActivityState().active?.label).not.toBe("once");
  });

  it("carries the caller's close and show delay through the store", () => {
    const close = vi.fn();
    const handle = beginActivity({ label: "Scene · loading", close, delayMs: 0 });

    expect(getActivityState().active?.close).toBe(close);
    expect(getActivityState().active?.delayMs).toBe(0);

    handle.end();
  });

  it("ends every operation at once, and leaves the store empty", () => {
    beginActivity({ label: "reshape" });
    beginActivity({ label: "map" });
    const listener = vi.fn();
    const unsubscribe = subscribeActivity(listener);

    endAllActivity();

    expect(getActivityState().operations).toHaveLength(0);
    expect(getActivityState().active).toBeNull();
    expect(listener).toHaveBeenCalled();

    // Nothing in flight: calling it again changes nothing and wakes nobody.
    const calls = listener.mock.calls.length;
    endAllActivity();
    expect(listener.mock.calls.length).toBe(calls);

    unsubscribe();
  });
});
