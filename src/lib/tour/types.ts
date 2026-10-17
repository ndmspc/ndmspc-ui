/**
 * NDMSPC UI — tutorial types.
 *
 * The words the tutorial shares: what a step is, what a hands-on step runs, and
 * the little context steps are filtered by. Framework-agnostic — the store
 * (`./store`) and the components (`components/NdmspcTour`) are built on these.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinations, NdmspcWorkspace } from "../room";
import type { NdmspcTourNeeds } from "./form";

/**
 * What the tutorial knows about the app it is running in: which view is up,
 * whether a room is open, and everything that room advertises — its tools, its
 * live form defaults and the combination it has already built. Published by the
 * mounted room (see `setTourContext`); empty until one is.
 */
export interface NdmspcTourContext {
  /** The active service view (the host's tab key); "" when unknown. */
  view: string;
  /** Whether a room is currently open. */
  connected: boolean;
  /** The open room's id, when it has one; "" otherwise. */
  roomId: string;
  /** The tool group the room is showing; "" when it has none. */
  group: string;
  /** The tools the room advertises (from its `tools/list`); empty when none. */
  tools: NdmspcMcpTool[];
  /** The room's live workspace schemas (current form defaults), per session/group key. */
  workspaces: Record<string, NdmspcWorkspace>;
  /** The room's combination tree — what has already been created. */
  combinations: NdmspcCombinations | null;
  /** The room's active session id ("" until it has said). */
  session: string;
  /** The groups the room holds a session for, so a tour knows whether one exists for its own group. */
  sessionGroups: string[];
  /**
   * Whether the open room is read-only. A tour *runs* things — it opens dialogs, fills forms and
   * presses Save & Run — and a read-only link may not, so no tour is offered there; the reference the
   * panel builds from the tools is still shown.
   */
  readOnly: boolean;
}

/** What a hands-on step runs when the user presses Run. */
export interface NdmspcTourRun {
  /** The tool to invoke, by full name (`ngnt_open`). */
  tool: string;
  /** Fixed arguments. Omitted: the step runs the tool with the room's live defaults at run time. */
  args?: Record<string, unknown>;
}

/** Where a callout sits relative to its target. */
export type NdmspcTourPlacement = "bottom" | "top" | "left" | "right" | "center";

/** One step of the guided tour. */
export interface NdmspcTourStep {
  /** Stable id, so a step can be recognised across builds. */
  id: string;
  /** The callout's heading. */
  title: string;
  /** One short paragraph, in plain language. */
  body: string;
  /**
   * What the step requires of the form a dialog is showing, when it requires anything: the card keeps its
   * **Next** disabled until the form is what it asks for (see `needsMet`).
   */
  needs?: NdmspcTourNeeds;
  /**
   * The `data-tour` value of the element to spotlight. Omitted for a step that
   * has nothing to point at — its card is centred instead.
   */
  target?: string;
  /**
   * The service view this step lives on. Before the step shows, the host is
   * asked to switch to it (see `NdmspcTour`'s `onNavigate`). A step whose view
   * is not offered by the build is dropped.
   */
  view?: string;
  /** Where the card sits relative to the target. Defaults to below it. */
  placement?: NdmspcTourPlacement;
  /** Only show the step when the context says so. */
  when?: (context: NdmspcTourContext) => boolean;
  /**
   * Wait for this step's target to appear instead of skipping the step when it
   * is not there yet — a dialog the user is about to open, say. While it waits
   * nothing is blocked, so the user can open it.
   */
  await?: boolean;
  /**
   * Move on by itself as soon as this `data-tour` element appears — the dialog a
   * previous step asked the user to open.
   */
  advanceOn?: string;
  /**
   * Whether the card offers **Next** (and **Done**). Defaults to `true`; set
   * `false` for a step the user completes by acting — opening the create dialog,
   * say — so the only way forward is to do it.
   */
  next?: boolean;
  /**
   * Move on when a drawing lands in the pads — for a step whose object the user just clicked (a click
   * draws), so the tour follows to the result.
   */
  draw?: boolean;
  /**
   * The tool group this step asks the user to pick: it advances only once the room is on that group,
   * so a wrong choice leaves the step waiting. The tool's own group, for its tour's first step.
   */
  pickGroup?: string;
  /**
   * A step that expands a tree node: the node's id, so the tour moves on once its children appear.
   * It targets the node's expander (`tree-expand:<id>`), not its row.
   */
  expandChildrenOf?: string;
  /**
   * A step the user runs — Save & Run, or a form of its own. It offers **no Next** (running it is the
   * interaction) and moves on when the step *after* it has something to point at: what the run produces
   * is what that step needs. A target already on screen when this step is shown was not produced by it,
   * so it is not taken as the signal.
   */
  waitForNext?: boolean;
  /**
   * Hold the step until the room is **quiet** — nothing in flight of ours, and none the room lists — once
   * it has been busy. A run's own card waits on this, and while it holds **nothing on the screen moves it
   * on**: the room reports the step as soon as it has taken it, minutes before the work is done, so the
   * element the card points at can go away mid-run. The wire going quiet is the only thing that ends it.
   */
  waitForIdle?: boolean;
  /**
   * A celebration step: the card throws a little party and lists the tool tours the room offers, each
   * a button that starts that tool's own tour. The room tour's climax.
   */
  celebrate?: boolean;
  /**
   * Only for a step that starts a session: it is dropped when the room already has one, so the tour
   * fits a room that was set up before it runs.
   */
  needsSession?: boolean;
  /**
   * Open this action's step in the Explorer (its form, filled with `params`, else the room's
   * defaults) while the step is shown. A tool's declared tutorial carries this per step.
   */
  focus?: NdmspcTourFocus;
}

/** What a step opens in the room's Explorer. */
export interface NdmspcTourFocus {
  /** The action to open, as a handler key (`browser/open`). */
  action: string;
  /** The arguments to fill its form with; omitted, the room's live defaults are used. */
  params?: Record<string, unknown>;
}
