import { afterEach, describe, expect, it, vi } from "vitest";

import type { NdmspcRoomInfo } from "../../rooms/types";
import { downloadText, roomExpiry, roomExpiryTitle } from "./format";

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

describe("a downloaded document", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hands the browser the text under the name and type it was given", async () => {
    // The helper is the one place a download is made, so this pins what the browser is handed: the
    // room's own file name for the macro, and its source as the text.
    const saved: Blob[] = [];
    const anchor = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("window", { document: { createElement: () => anchor } });
    vi.stubGlobal("URL", {
      createObjectURL: (blob: Blob) => {
        saved.push(blob);
        return "blob:macro";
      },
      revokeObjectURL: vi.fn(),
    });

    downloadText("ngnt_1.C", "void ngnt_1() {}\n", "text/x-c++src");

    expect(anchor.download).toBe("ngnt_1.C");
    expect(anchor.href).toBe("blob:macro");
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.type).toBe("text/x-c++src");
    await expect(saved[0]!.text()).resolves.toBe("void ngnt_1() {}\n");
  });
});
