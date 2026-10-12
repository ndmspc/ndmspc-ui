import { afterEach, describe, expect, it, vi } from "vitest";

import {
  activityTextOf,
  busyActionsOf,
  clearRoomBusy,
  getRoomBusy,
  publishRoomBusy,
  remoteActivitiesOf,
  subscribeRoomBusy,
} from "./busy";
import type { NdmspcBusyAction } from "./busy";
import type { NdmspcCombinationNode } from "./types";

afterEach(() => clearRoomBusy());

const ROOTS: NdmspcCombinationNode[] = [
  {
    id: "i1",
    action: "ngnt/open",
    label: "a.root",
    children: [{ id: "i2", action: "ngnt/reshape", label: "x ([[0,1]])", children: [] }],
  },
];

const ENTRY: NdmspcBusyAction = {
  id: "req-1",
  action: "ngnt/reshape",
  path: ["i1", "i2"],
  method: "POST",
  elapsedMs: 2000,
};

describe("busy store", () => {
  it("publishes, notifies and clears", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRoomBusy(listener);
    expect(getRoomBusy()).toEqual([]);

    publishRoomBusy([{ id: "a", label: "Tool · reshape", detail: "", describe: "", startedAt: 1 }]);
    expect(getRoomBusy()).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    clearRoomBusy();
    expect(getRoomBusy()).toEqual([]);
    unsubscribe();
  });

  it("keeps the array when the same waits are published again", () => {
    publishRoomBusy([
      { id: "a", label: "Tool · reshape", detail: "x", describe: "d", startedAt: 1000 },
    ]);
    const first = getRoomBusy();
    // The same job, a heartbeat later: the array is kept, so `startedAt` does not jump every second.
    publishRoomBusy([
      { id: "a", label: "Tool · reshape", detail: "x", describe: "d", startedAt: 9999 },
    ]);
    expect(getRoomBusy()).toBe(first);
  });
});

describe("busyActionsOf", () => {
  it("reads the heartbeat's entries and ignores rubbish", () => {
    expect(busyActionsOf(undefined)).toEqual([]);
    expect(busyActionsOf([{ no: "id" }])).toEqual([]);
    expect(
      busyActionsOf([
        { id: "r", action: "ngnt/reshape", path: ["i1"], method: "POST", elapsedMs: 5 },
      ]),
    ).toEqual([{ id: "r", action: "ngnt/reshape", path: ["i1"], method: "POST", elapsedMs: 5 }]);
  });
});

describe("remoteActivitiesOf", () => {
  it("maps an entry to the same label, detail and sentence the local path builds", () => {
    const [one] = remoteActivitiesOf([ENTRY], ROOTS, new Set(), false, () => {});
    expect(one.label).toBe("Tool · reshape");
    expect(one.detail).toBe("a.root / x ([[0,1]])");
    expect(one.describe).toBe("The room is working on this — it can take a while.");
    expect(one.cancel).toBeTypeOf("function");
  });

  it("attaches cancel only for an owner, and filters this client's own ids", () => {
    expect(remoteActivitiesOf([ENTRY], ROOTS, new Set(), false, () => {})[0].cancel).toBeTypeOf(
      "function",
    );
    expect(remoteActivitiesOf([ENTRY], ROOTS, new Set(), true, () => {})[0].cancel).toBeUndefined();
    expect(remoteActivitiesOf([ENTRY], ROOTS, new Set([ENTRY.id]), false, () => {})).toHaveLength(
      0,
    );
  });

  it("derives startedAt from the server's age", () => {
    const before = Date.now();
    const [one] = remoteActivitiesOf([ENTRY], ROOTS, new Set(), false, () => {});
    expect(one.startedAt).toBeGreaterThanOrEqual(before - ENTRY.elapsedMs);
    expect(one.startedAt).toBeLessThanOrEqual(Date.now() - ENTRY.elapsedMs);
  });
});

describe("activityTextOf", () => {
  it("names a room action without a tool group", () => {
    const text = activityTextOf(
      { id: "r", action: "session", path: [], method: "GET", elapsedMs: 0 },
      [],
    );
    expect(text.label).toBe("Room · session");
  });
});
