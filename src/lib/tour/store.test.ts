import { describe, expect, it } from "vitest";

import { helpPointerStep, HELP_POINTER_GROUP, WORKFLOW_TOUR_ID } from "./steps";
import { getTourState, startTour } from "./store";
import type { NdmspcTourStep } from "./types";

/** A step that needs nothing of the room, so a run can be started without a context. */
function step(id: string): NdmspcTourStep {
  return { id, title: id, body: "", target: "room-group" };
}

describe("the steps a run walks", () => {
  it("ends every tour on where Help is", () => {
    startTour([step("a"), step("b")]);

    // What the caller asked for, then the Help pointer: a tour that was walked is one to find again.
    expect(getTourState().steps.map((one) => one.id)).toEqual(["a", "b", "help.pointer"]);
  });

  it("leaves the Help pointer's own run alone", () => {
    startTour([helpPointerStep()], HELP_POINTER_GROUP);

    // One card, not two pointing at the same button.
    expect(getTourState().steps.map((one) => one.id)).toEqual(["help.pointer"]);
  });

  it("names the tour a run is, so finishing it can be remembered", () => {
    startTour([step("a")]);
    expect(getTourState().tourId).toBe(WORKFLOW_TOUR_ID);

    // The one-step Help pointer is nobody's tour: there is nothing to mark finished.
    startTour([helpPointerStep()], HELP_POINTER_GROUP);
    expect(getTourState().tourId).toBe("");
  });
});
