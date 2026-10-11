import { describe, expect, it } from "vitest";

import { buildSteps, helpPointerStep, tourSteps } from "./steps";
import { EMPTY_TOUR_CONTEXT } from "./store";
import type { NdmspcTourContext } from "./types";

/** A context with the given overrides. */
function context(patch: Partial<NdmspcTourContext> = {}): NdmspcTourContext {
  return { ...EMPTY_TOUR_CONTEXT, ...patch };
}

describe("tour steps", () => {
  it("runs the room-list steps while no room is open", () => {
    const ids = buildSteps(context()).map((step) => step.id);
    expect(ids).toEqual([
      "welcome",
      "rooms.connection",
      "rooms.create",
      "rooms.create.form",
      "rooms.wait",
      "rooms.enter",
      "room.celebrate",
    ]);
  });

  it("runs the in-room steps once a room is open", () => {
    const ids = buildSteps(context({ roomId: "alice-mine" })).map((step) => step.id);
    expect(ids).toEqual([
      "welcome",
      "room.connect",
      "room.view",
      "room.run",
      "room.pads",
      "room.celebrate",
    ]);
  });

  it("returns a fresh copy each call", () => {
    const first = tourSteps();
    first[0]!.title = "changed";
    expect(tourSteps()[0]!.title).toBe("Welcome to NDMSPC");
  });

  it("points the one-time Help pointer at the Help button", () => {
    const step = helpPointerStep();
    expect(step.id).toBe("help.pointer");
    expect(step.target).toBe("help");
  });
});
