/**
 * NDMSPC UI — the tutorial's state.
 *
 * A tiny module-level store, like `activity/` and `boot/`: the app can start the
 * tour and publish what the tour needs, and the component
 * (`components/NdmspcTour`) renders it — without either importing the other.
 *
 * It holds: whether a step-by-step tour is running and where it is, the little context steps are
 * filtered by (published by the mounted room), and the step the Explorer is asked to open (a tool's
 * declared tutorial carries one per step). The Explorer itself reads that step from the combination
 * state (`explorer/state.ts`), where it is published with the group and session it belongs to; this is
 * the tour's own record of the same step.
 */
import { groupOfTool, groupOfToolInfo, toolTourSteps } from "./tools";
import type { NdmspcTourContext, NdmspcTourFocus, NdmspcTourStep } from "./types";

/** What the tutorial renders. */
export interface NdmspcTourState {
  /** Whether a step-by-step tour is on screen. */
  running: boolean;
  /** The step being shown. */
  index: number;
  /** The steps of this run. */
  steps: NdmspcTourStep[];
  /** The group a running tool tour is about; "" for the workflow tour. */
  group: string;
  /** What the app has told the tour about itself. */
  context: NdmspcTourContext;
  /** The step the Explorer is asked to open (a tool's `focus`), or null. */
  focus: NdmspcTourFocus | null;
  /** How many drawings have arrived (a tool drew into the pads); a step may advance on one. */
  draws: number;
  /** Whether the Help panel is open — the app's Help/Tour button opens it. */
  helpOpen: boolean;
}

/** The context before a room has published anything. */
export const EMPTY_TOUR_CONTEXT: NdmspcTourContext = Object.freeze({
  view: "",
  connected: false,
  roomId: "",
  group: "",
  tools: [],
  workspaces: {},
  combinations: null,
  session: "",
  sessionGroups: [],
  readOnly: false,
});

type Listener = () => void;

let state: NdmspcTourState = Object.freeze({
  running: false,
  index: 0,
  steps: [],
  group: "",
  context: EMPTY_TOUR_CONTEXT,
  focus: null,
  draws: 0,
  helpOpen: false,
});

const listeners = new Set<Listener>();

function commit(patch: Partial<NdmspcTourState>): void {
  state = Object.freeze({ ...state, ...patch });
  for (const listener of listeners) listener();
}

/** Current state; the reference only changes when the state does. */
export function getTourState(): NdmspcTourState {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeTour(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Starts a step-by-step tour. A no-op when there are no steps. */
export function startTour(steps: NdmspcTourStep[], group = ""): void {
  if (steps.length === 0) return;
  commit({ running: true, index: 0, steps, group, focus: null });
}

/** Starts the tour a tool declares. A no-op when the tool declares none. */
export function startToolTour(tool: string): void {
  // Which group the tool is in, as a **session** counts it: the group the room published (`ndmspc/ngnt`),
  // not the name's own spelling — the two differ once a key has a namespace, and a session is keyed by
  // the former.
  const info = state.context.tools.find((one) => one.name === tool);
  const group = info === undefined ? groupOfTool(tool) : groupOfToolInfo(info);
  // The session lead-in is only for a group with no session of its own: the room's *active* session may
  // belong to another group, so ask about this tool's group.
  const hasSession = state.context.sessionGroups.includes(group);
  const steps = toolTourSteps(state.context.tools, tool, hasSession);
  if (steps.length === 0) return;
  commit({ running: true, index: 0, steps, group, focus: null });
}

/** Ends the guided tour. */
export function stopTour(): void {
  commit({ running: false, index: 0, focus: null });
}

/** Moves to a step, kept within the run's bounds. */
export function setTourIndex(index: number): void {
  const last = Math.max(0, state.steps.length - 1);
  commit({ index: Math.max(0, Math.min(index, last)) });
}

/** Advances one step. */
export function nextTour(): void {
  setTourIndex(state.index + 1);
}

/** Goes back one step. */
export function backTour(): void {
  setTourIndex(state.index - 1);
}

/** The step the Explorer should open (the current step's `focus`), or null. */
export function setTourFocus(focus: NdmspcTourFocus | null): void {
  commit({ focus });
}

/** A drawing arrived (a tool drew into the pads) — what a step that names an object advances on. */
export function countDraw(): void {
  commit({ draws: state.draws + 1 });
}

/** Opens the Help panel (the app's Help/Tour button). */
export function openHelp(): void {
  commit({ helpOpen: true });
}

/** Closes the Help panel. */
export function closeHelp(): void {
  commit({ helpOpen: false });
}

/** Merges what the app knows into the context steps are filtered by. */
export function setTourContext(patch: Partial<NdmspcTourContext>): void {
  commit({ context: { ...state.context, ...patch } });
}

/** Forgets the published context (a room was unmounted). */
export function clearTourContext(): void {
  commit({ context: EMPTY_TOUR_CONTEXT });
}
