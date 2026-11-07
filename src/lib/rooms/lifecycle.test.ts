/**
 * What the room's page notices about its own room, from `room/status` answers.
 */
import { describe, expect, it } from "vitest";

import { GONE_CONFIRMATIONS, lifecycleOf, shouldWatchRoom } from "./lifecycle";
import type { RoomLifecycleBaseline } from "./lifecycle";
import type { NdmspcRoomStatus } from "./types";

/** A status answer with only the fields the decision reads. */
function status(fields: Partial<NdmspcRoomStatus>): NdmspcRoomStatus {
  return {
    room: "r",
    name: "ndmspc-room-r",
    param: "room",
    tracked: true,
    exists: true,
    ...fields,
  } as NdmspcRoomStatus;
}

describe("lifecycleOf", () => {
  it("reports the room gone once its Service is not there", () => {
    const first = lifecycleOf(null, status({ revision: "a" }));
    const second = lifecycleOf(first.baseline, status({ exists: false, tracked: false }));
    expect(second.event).toEqual({ type: "gone" });
  });

  it("reports nothing while the revision is the same", () => {
    const first = lifecycleOf(null, status({ revision: "ndmspc-room-r-00001" }));
    expect(first.event).toBeNull();
    const second = lifecycleOf(first.baseline, status({ revision: "ndmspc-room-r-00001" }));
    expect(second.event).toBeNull();
  });

  it("reports a roll once the revision changes", () => {
    const first = lifecycleOf(null, status({ revision: "ndmspc-room-r-00001" }));
    const second = lifecycleOf(first.baseline, status({ revision: "ndmspc-room-r-00002" }));
    expect(second.event).toEqual({ type: "rolled", revision: "ndmspc-room-r-00002" });
  });

  it("establishes the baseline on the first read rather than reporting a roll", () => {
    expect(lifecycleOf(null, status({ revision: "b" })).event).toBeNull();
  });

  it("says nothing for a room the router forgot but that still exists", () => {
    const first = lifecycleOf(null, status({ revision: "a" }));
    // A restarted router has no tracking entry yet; the Service is still there.
    const second = lifecycleOf(first.baseline, status({ tracked: false, revision: "a" }));
    expect(second.event).toBeNull();
  });

  it("waits for a revision to be known before comparing any", () => {
    const first = lifecycleOf(null, status({}));
    expect(first.baseline.revision).toBe("");
    const second = lifecycleOf(first.baseline, status({ revision: "a" }));
    expect(second.event).toBeNull();
  });

  it("carries the newest answer into the baseline", () => {
    const first = lifecycleOf(null, status({ revision: "a" }));
    const second = lifecycleOf(first.baseline, status({ revision: "b" }));
    expect(second.baseline).toEqual({ exists: true, revision: "b" });
  });

  it("takes more than one answer to call a room gone", () => {
    expect(GONE_CONFIRMATIONS).toBeGreaterThan(1);

    // What the hook does with the same answers: a single one is not enough.
    let confirmations = 0;
    let baseline: RoomLifecycleBaseline | null = lifecycleOf(
      null,
      status({ revision: "a" }),
    ).baseline;
    const answer = lifecycleOf(baseline, status({ exists: false }));
    baseline = answer.baseline;
    if (answer.event?.type === "gone") confirmations += 1;
    expect(confirmations).toBe(1);
    expect(confirmations < GONE_CONFIRMATIONS).toBe(true);
  });
});

describe("shouldWatchRoom", () => {
  it("watches a room that came through a router", () => {
    expect(shouldWatchRoom(true, "test")).toBe(true);
  });

  it("does not watch the default single-room server, which has no room id", () => {
    // `ndmspc-server` on its own: a bare `/api`, so `roomIdOf` answers "".
    expect(shouldWatchRoom(true, "")).toBe(false);
  });

  it("does not watch when there is no router client at all", () => {
    expect(shouldWatchRoom(false, "test")).toBe(false);
  });
});
