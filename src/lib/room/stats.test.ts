/**
 * A room's heartbeat carries the reading before it (`payload.previous`) on the frame a client is sent
 * as it connects, so the CPU rate — which only exists between two samples — is there from the start.
 * These cover reading that, and the ways a frame can arrive without a usable one.
 */
import { describe, expect, it } from "vitest";

import { previousSampleOf } from "./NdmspcRoomSession";

describe("the reading a heartbeat carries as the previous one", () => {
  it("places it on the browser's clock, the gap back", () => {
    // The gap is a duration, not a timestamp: the browser's clock is not the cluster's.
    const heartbeat = { previous: { afterMs: 10_000, system: { cpu_total: 5, cpu_user: 4 } } };
    expect(previousSampleOf(heartbeat, 1_700_000_000_000)).toEqual({
      at: 1_700_000_000_000 - 10_000,
      system: { cpu_total: 5, cpu_user: 4 },
    });
  });

  it("is null when the frame carries none, a useless gap, or no reading", () => {
    expect(previousSampleOf(null, 1)).toBeNull();
    expect(previousSampleOf({}, 1)).toBeNull();
    // A frame with no `previous` (the periodic broadcast: a connected client has its own samples).
    expect(previousSampleOf({ system: { cpu_total: 5 } }, 1)).toBeNull();
    // A gap too short to divide by, and a gap that is not a duration at all.
    expect(previousSampleOf({ previous: { afterMs: 0, system: { cpu_total: 5 } } }, 1)).toBeNull();
    expect(previousSampleOf({ previous: { afterMs: -1, system: { cpu_total: 5 } } }, 1)).toBeNull();
    expect(
      previousSampleOf({ previous: { afterMs: "10s", system: { cpu_total: 5 } } }, 1),
    ).toBeNull();
    // The gap is there but there is no reading to compare against.
    expect(previousSampleOf({ previous: { afterMs: 10_000 } }, 1)).toBeNull();
    expect(previousSampleOf({ previous: { afterMs: 10_000, system: {} } }, 1)).toBeNull();
  });
});
