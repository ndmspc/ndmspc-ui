import { describe, expect, it } from "vitest";

import type { NdmspcRoomInfo } from "../../rooms/types";
import { roomExpiry, roomExpiryTitle } from "./format";

/** A room as `room/list` reports it, with only what a case cares about changed. */
function room(over: Partial<NdmspcRoomInfo> = {}): NdmspcRoomInfo {
  return {
    name: "ndmspc-room-test",
    room: "test",
    revision: "ndmspc-room-test-00001",
    lastSeen: 0,
    ready: true,
    replicas: 0,
    active: false,
    activeSince: 0,
    state: "ready",
    preparing: false,
    phase: "",
    error: "",
    code: "",
    startedAt: 0,
    ...over,
  };
}

/** The clock an instant reads as, whatever the machine's timezone is. */
function clock(epochSeconds: number): string {
  const at = new Date(epochSeconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
}

// A room whose pod started ten minutes before the reading.
const SINCE = 1_700_000_000;
const NOW = SINCE * 1000 + 10 * 60 * 1000;

describe("a room in use", () => {
  it("says how long it has been in use, and since when", () => {
    const inUse = room({ active: true, replicas: 1, activeSince: SINCE });
    expect(roomExpiry(inUse, 86400, NOW)).toBe(`in use 10m (${clock(SINCE)})`);
    expect(roomExpiryTitle(inUse, NOW)).toBe(
      `in use since ${clock(SINCE)} · 10m so far · never swept`,
    );
  });

  it("says only that it is in use when the pod's start is not known", () => {
    // The router found a pod but could not read when it started: the fact still stands.
    const inUse = room({ active: true, replicas: 1, activeSince: 0 });
    expect(roomExpiry(inUse, 86400, NOW)).toBe("in use");
    expect(roomExpiryTitle(inUse, NOW)).toBe(
      "in use — the router never sweeps a room with a running pod",
    );
  });
});

describe("a room that is not in use", () => {
  it("counts down to when the sweep takes it", () => {
    const idle = room({ lastSeen: SINCE });
    expect(roomExpiry(idle, 3600, NOW)).toBe("deleted in 50m");
    expect(roomExpiryTitle(idle, NOW)).toBe("last seen 10m ago");
  });

  it("still says what the countdown cannot", () => {
    // No sweep at all on this deployment, and a room the router never stamped.
    expect(roomExpiry(room({ lastSeen: SINCE }), 0, NOW)).toBe("not swept");
    expect(roomExpiry(room({ lastSeen: 0 }), 3600, NOW)).toBe("unknown");
  });

  it("reports a room being created by how long its creation has run", () => {
    const creating = room({ preparing: true, lastSeen: SINCE });
    expect(roomExpiryTitle(creating, NOW)).toBe("creating");
  });
});
