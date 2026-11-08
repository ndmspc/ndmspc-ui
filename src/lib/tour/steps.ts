/**
 * NDMSPC UI — the default guided-tour steps.
 *
 * The walkthrough of the room workflow, in the order it is performed: the room
 * list, then the room opened from it. It is scoped to the rooms view, so the
 * steps do not switch views; which of them apply is decided by the context
 * (`when`) — the list steps while no room is open, the in-room steps once one is.
 *
 * Nothing here names a tool: what a room offers is read from `tools/list`, not
 * written down (see `./tools` for the per-tool tour).
 */
import type { NdmspcTourContext, NdmspcTourStep } from "./types";

/** On the room list: no room is open. */
function onList(context: NdmspcTourContext): boolean {
  return context.roomId === "";
}

/** Inside a room: one is open (entered from the list). */
function inRoom(context: NdmspcTourContext): boolean {
  return context.roomId !== "";
}

/** The steps, in order. Copied per call so a caller cannot mutate the source. */
const DEFAULT_STEPS: readonly NdmspcTourStep[] = [
  {
    id: "welcome",
    title: "Welcome to NDMSPC",
    body: "Rooms are where your work lives, and tools do the work inside them. This short tour walks the room workflow.",
    placement: "center",
  },
  {
    id: "rooms.connection",
    target: "rooms-connection",
    title: "The room service",
    body: "This is how you reach the room service. It turns green once the list is live.",
    placement: "bottom",
    when: onList,
  },
  {
    id: "rooms.create",
    target: "rooms-create",
    title: "Create a room",
    body: "Press Create to open the create dialog — we will look at it next.",
    placement: "bottom",
    when: onList,
    advanceOn: "create-room",
    next: false,
  },
  {
    id: "rooms.create.form",
    target: "create-room",
    title: "The create dialog",
    body: "Give the room an id — it is created in the background and named after you, and an id that already exists opens that room. Pick a Size when the deployment offers one, and optionally a Config to start the room from a saved workspace. Press Create when you are ready.",
    placement: "bottom",
    when: onList,
    await: true,
    next: false,
  },
  {
    id: "rooms.wait",
    target: "rooms-state",
    title: "Watch it start",
    body: "The selected room's state is here: it reads preparing while the room starts, then active. It keeps updating as the cluster reports the pod. Once it is active, press Next.",
    placement: "bottom",
    when: onList,
    await: true,
  },
  {
    id: "rooms.enter",
    target: "rooms-enter",
    title: "Enter the room",
    body: "Once it is active, press Enter at the end of its row to go in — everything you do happens inside the room.",
    placement: "bottom",
    when: onList,
    // Pressing Enter is the interaction, so there is no Next to press: the step follows the user into
    // the room and moves on by itself once that button is gone from the screen.
    await: true,
    next: false,
  },
  {
    id: "room.connect",
    target: "room-connect",
    title: "Open the room",
    body: "Connect to open the room and load what it can do — it is in the room's menu, at the right of the bar.",
    placement: "bottom",
    when: inRoom,
  },
  {
    id: "room.view",
    target: "room-view",
    title: "Tools or Explorer",
    body: "Choose Tools to list what the room can do, or Explorer to run a step and see the result.",
    placement: "bottom",
    when: inRoom,
  },
  {
    id: "room.run",
    title: "Run a step, see the result",
    body: "In Explorer, pick a step, fill in its arguments and run it. Everything a tool draws lands in the pads. For a guided run of one tool, use Help → Tools and press Tour.",
    placement: "center",
    when: inRoom,
  },
  {
    id: "room.pads",
    target: "room-pads",
    title: "The pads",
    body: "Anything a tool draws is shown here.",
    placement: "top",
    when: inRoom,
  },
  {
    // The finale, and the last step: whether the tour was taken from the rooms list (where the room is
    // made) or from inside one, this is where it lands. Not gated on a room being open — a tour started
    // from the list would drop it, which is the one place it is most wanted. Help is folded in here
    // rather than left to a step of its own: a user who starts one of the tours below is done with this
    // one, so nothing may be waiting after it.
    id: "room.celebrate",
    title: "You have a room",
    body: "That is a room you set up yourself — a place to work, with tools to do the work. How to drive one is the last piece, and the room can show you.",
    placement: "center",
    celebrate: true,
  },
];

/** A fresh copy of the default steps. */
export function tourSteps(): NdmspcTourStep[] {
  return DEFAULT_STEPS.map((step) => ({ ...step }));
}

/**
 * The `group` of the one-time Help pointer run - a sentinel, not a real tool group: it only tells
 * `NdmspcTour` that this run is neither the workflow tour (no group) nor a tool tour, so skipping it
 * neither marks the workflow seen nor points at Help again.
 */
export const HELP_POINTER_GROUP = "__help";

/** The name the room workflow's tour is remembered by, where a tool's tours name their own (see `tourIdOf`). */
export const WORKFLOW_TOUR_ID = "workflow";

/**
 * The single step that points at Help, run **last in every tour** (`startTour` appends it) and on its
 * own when someone skips the workflow tour: Help is where a tour can be taken again, so wherever a tour
 * ends, say where it is. It targets the Help button (`data-tour="help"`).
 */
export function helpPointerStep(): NdmspcTourStep {
  return {
    id: "help.pointer",
    target: "help",
    title: "Find this again in Help",
    body: "You can take this tour again whenever you like: open Help — the ? in the top bar — for it, and for the other guided tours.",
    placement: "bottom",
  };
}

/**
 * The steps to run here and now: the default list with the steps whose view
 * this build does not offer dropped, and the steps whose `when` says no. When
 * `availableViews` is omitted, no step is dropped for its view.
 */
export function buildSteps(
  context: NdmspcTourContext,
  availableViews?: readonly string[],
): NdmspcTourStep[] {
  const views = availableViews === undefined ? null : new Set(availableViews);
  return DEFAULT_STEPS.filter((step) => {
    if (step.view !== undefined && views !== null && !views.has(step.view)) return false;
    return step.when === undefined || step.when(context);
  }).map((step) => ({ ...step }));
}
