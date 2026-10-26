import { afterEach, describe, expect, it, vi } from "vitest";

import { endAllActivity, getActivityState } from "@/lib/activity";
import { beginSceneWait, endSceneWait, SCENE_CANCEL_EVENT } from "./sceneWait";

afterEach(() => {
  endSceneWait();
  endAllActivity();
  vi.unstubAllGlobals();
});

describe("the 3D scene wait", () => {
  it("registers one operation however often it is begun", () => {
    beginSceneWait();
    beginSceneWait();

    expect(getActivityState().operations).toHaveLength(1);
    expect(getActivityState().active?.label).toBe("Scene · loading");
    // Shown at once: the overlay's usual delay would outlast most of the mount.
    expect(getActivityState().active?.delayMs).toBe(0);
  });

  it("ends it once, and ending it again is harmless", () => {
    beginSceneWait();
    endSceneWait();

    expect(getActivityState().operations).toHaveLength(0);
    expect(() => endSceneWait()).not.toThrow();
  });

  it("closes by ending the wait and asking the pad to leave 3D", () => {
    const dispatch = vi.fn();
    vi.stubGlobal("window", { dispatchEvent: dispatch });

    beginSceneWait();
    const close = getActivityState().active?.close;
    expect(close).toBeTypeOf("function");
    close?.();

    expect(getActivityState().operations).toHaveLength(0);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const event = dispatch.mock.calls[0]?.[0] as CustomEvent | undefined;
    expect(event?.type).toBe(SCENE_CANCEL_EVENT);
  });
});
