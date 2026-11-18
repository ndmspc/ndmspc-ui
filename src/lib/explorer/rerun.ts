/**
 * NDMSPC UI — what a branch needs to (re)run.
 *
 * A combination is a tree of instances; the room keeps **one live chain per group/session** and reports
 * which nodes that is (`combinations.active`). A run dialog opens on a branch and has to say which of its
 * steps are already live and which must run again — the port of the legacy app's "Running Workspace", whose
 * rule was "from the first step that is not on the server onward".
 *
 * The live `active` path answers that: a step is stale once the branch stops agreeing with it, so the stale
 * steps are always a **suffix** — diverging siblings have disjoint subtrees, so a branch cannot rejoin a
 * live chain it left. `active` is the room's one chain, so a branch under another session simply has no live
 * prefix. The rules live here, pure and apart from the dialog, the way `stack.ts` does for the pane.
 */
import type { NdmspcCombinationNode } from "../room/types";
import { splitToolName } from "../tools";
import { toolNameOf } from "./actions";
import type { StackDraft } from "./stack";

/** One step of a branch, as the run dialog lists it. */
export interface RerunStep {
  /** The element's level, 0 being the branch's root. */
  depth: number;
  /** The tree node's id. */
  nodeId: string;
  /** The action's handler key (`ngnt/reshape`). */
  action: string;
  /** The action's short name (`reshape`). */
  short: string;
  /** What the step reads as: the node's own label, or its action's short name. */
  label: string;
  /** The node's stored arguments — what a rerun sends. */
  params: Record<string, unknown>;
  /**
   * What the step recorded for itself — the layer a drill landed on, the object a browser step picked.
   * Absent for a step that recorded nothing, and for a saved step, which the room has not run.
   */
  state?: Record<string, unknown>;
  /** Whether it must (re)run: off the branch's live prefix. */
  stale: boolean;
  /** Whether the room reports this step live at this position. */
  onServer: boolean;
  /** Whether this step is only saved in the pane and the room does not have it yet. */
  draft?: boolean;
}

/** What a run dialog is about: the tree, the branch, and the live chain. */
export interface RerunInput {
  /** The tree's roots — the combinations the room holds. */
  roots: NdmspcCombinationNode[];
  /** The picked node ids, root first: the branch the dialog lists. */
  path: string[];
  /** The live chain's node ids, as the room reports them (`combinations.active`). */
  active: string[];
  /**
   * Whether the whole branch belongs to a **live session** — an open file the room holds. Its steps are
   * materialized for that session, so all of them read "on server" without having to be the room's one
   * active chain. (The room lists its sessions; a session that is not the active one still has its objects.)
   */
  live?: boolean;
  /**
   * The steps the user saved in the pane, by level — the configuration they built forward before running.
   * A saved step has no node yet, so it is listed after the branch's existing steps and is always stale.
   * A saved level that *does* correspond to an existing node overrides that node's arguments (an edit the
   * user saved), so the run uses what was configured rather than what the room last ran.
   */
  saved?: Record<number, StackDraft>;
}

/**
 * The steps of a branch, each marked with whether it needs (re)running.
 *
 * The branch is walked node by node; an id that is not a real node (a draft the pane shows but the room
 * does not have) ends the walk. The steps the user saved past the last node are appended after it, since
 * they are the rest of the configuration about to be created. The steps before the first disagreement with
 * the live chain are the live prefix; the saved steps, and everything from the first disagreement on, are
 * stale.
 *
 * @return The branch's steps, shallowest first. Empty when the branch resolves to no node and nothing was
 *         saved.
 */
export function rerunStepsOf({
  roots,
  path,
  active,
  saved = {},
  live = false,
}: RerunInput): RerunStep[] {
  const steps: RerunStep[] = [];
  let siblings = roots;
  for (let depth = 0; depth < path.length; depth++) {
    const node = siblings.find((one) => one.id === path[depth]);
    if (node === undefined) break;
    const short = splitToolName(toolNameOf(node.action)).action;
    // A saved edit to an existing step wins over the node's own arguments: the run uses what was saved.
    const savedHere = saved[depth];
    steps.push({
      depth,
      nodeId: node.id,
      action: node.action,
      short,
      label: node.label,
      params: savedHere === undefined ? { ...(node.params ?? {}) } : { ...savedHere.values },
      // The state is the room's own recording of what the step did, so a saved edit to its arguments does
      // not replace it: editing a step's form does not undo where it last landed.
      ...(node.state === undefined ? {} : { state: node.state }),
      stale: false,
      onServer: false,
    });
    siblings = node.children;
  }

  // The configuration built past the last node: saved steps the room does not have yet.
  for (let depth = steps.length; saved[depth] !== undefined; depth++) {
    const entry = saved[depth];
    if (entry === undefined) break;
    steps.push({
      depth,
      nodeId: "",
      action: entry.action,
      short: splitToolName(toolNameOf(entry.action)).action,
      label: "",
      params: { ...entry.values },
      stale: true,
      onServer: false,
      draft: true,
    });
  }

  // A branch that belongs to a live session is live in full (its objects are materialized for that
  // session); otherwise the room's one active chain decides the live prefix, and everything from the first
  // disagreement on is stale. A chain that belongs to another session shares no position, so the whole
  // branch reads stale.
  let keep = live ? steps.length : 0;
  if (!live) {
    while (keep < active.length && keep < steps.length) {
      const step = steps[keep];
      const node = active[keep];
      if (step === undefined || node === undefined || node !== step.nodeId) break;
      // A step the user saved runs again: they asked for it, even if its arguments look unchanged.
      if (saved[keep] !== undefined) break;
      keep += 1;
    }
  }
  steps.forEach((step, index) => {
    const onServer = step.draft !== true && index < keep;
    step.stale = !onServer;
    step.onServer = onServer;
  });
  return steps;
}

/**
 * The steps a run dialog opens on: the stale suffix, from the first step that needs (re)running.
 *
 * Empty when the branch is already live — nothing is preselected, so Execute stays off until the user
 * checks a step to force a rerun.
 */
export function preselected(steps: RerunStep[]): Set<number> {
  const first = steps.findIndex((one) => one.stale);
  const next = new Set<number>();
  if (first === -1) return next;
  for (let i = first; i < steps.length; i++) next.add(i);
  return next;
}

/**
 * The checks with every **edited** step added, and the path below it with them.
 *
 * A tick and an edit are different things and both have to be honoured: a tick is the user saying "run
 * this", an edit is a form saying "I no longer match what the room ran". Adding them together is what keeps
 * a change from going unnoticed just because the user had also ticked something else — and a step cannot
 * rerun without the steps under it, so an edited `map` takes `map` and everything below.
 *
 * @param selected The checks as they stand.
 * @param edited   The depths whose form was changed.
 * @param count    How many steps the branch has, so an edit takes the whole tail.
 * @return A new selection; the one passed in is left alone.
 */
export function withEdited(
  selected: ReadonlySet<number>,
  edited: Iterable<number>,
  count: number,
): Set<number> {
  const next = new Set(selected);
  for (const depth of edited) {
    for (let level = depth; level < count; level++) next.add(level);
  }
  return next;
}

/**
 * Whether two argument records say the same thing, whatever order their keys were written in.
 *
 * A step's arguments come back from the room as JSON and are held in a form as plain objects, so the same
 * arguments can differ by key order alone (a form rebuilt from a schema sorts differently from the reply).
 * Comparing them is how a pane tells a step that **still matches what the room ran** from one the user has
 * edited, which is the difference between "nothing to run" and "run it again".
 */
export function sameArguments(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((one, index) => sameArguments(one, b[index]));
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && sameArguments(left[key], right[key]));
}

/**
 * Select or deselect a step, and with it everything below it — the legacy checkbox rule.
 *
 * Checking row `index` selects it and every step after it (a step cannot rerun without its dependents);
 * unchecking it drops it and leaves the steps before it as they were. The selection is therefore always a
 * contiguous suffix, which is what makes "check a higher step to force a rerun from there" work.
 */
export function toggleStep(
  selected: ReadonlySet<number>,
  index: number,
  count: number,
): Set<number> {
  const start = selected.has(index) ? index + 1 : index;
  const next = new Set<number>();
  for (let i = start; i < count; i++) next.add(i);
  return next;
}

/** One saved combination: a root and the chain beneath it, as the run dialog lists it. */
export interface RerunCombination {
  /** The root node's id. */
  rootId: string;
  /** What it reads as: the root's own label, or its action's short name. */
  label: string;
  /** The chain's steps, shallowest first. */
  steps: RerunStep[];
  /** Whether any of its steps needs (re)running. */
  stale: boolean;
}

/** What the combination list is built from: the tree, the live chain, and the pick. */
export interface CombinationsInput {
  /** The tree's roots — one combination each. */
  roots: NdmspcCombinationNode[];
  /** The live chain's node ids, as the room reports them (`combinations.active`). */
  active: string[];
  /**
   * The picked branch (ids, root first). Its combination is shown as that branch — what the pane is on —
   * rather than the room's live one, so picking a different branch shows that branch and its own steps.
   */
  pickedPath?: string[];
  /**
   * The room's live sessions, by root id — the open files it holds. A combination that is one of them is
   * live in full, so every open session reads "on server" rather than only the room's one active chain.
   */
  sessions?: string[];
  /**
   * The steps the user saved in the pane, by level — so a step that is configured but not yet created is
   * listed too (and reads as needing a run).
   */
  saved?: Record<number, StackDraft>;
}

/**
 * Whether a combination is a **live session**: an open file the room holds, whose steps are materialized
 * for that session, so all of them read "on server" without having to be the room's one active chain.
 *
 * The room's active session is the exception: it is diffed against `active`, so a branch picked off its
 * live chain still shows that its own steps have not run. A session that has started but not run its
 * first step is not live either — its root marks itself `pending` (see `NdmspcCombinationNode.params`).
 */
export function liveRootOf(
  root: NdmspcCombinationNode,
  active: string[],
  sessions: string[] | undefined,
): boolean {
  if (sessions === undefined || !sessions.includes(root.id)) return false;
  if (root.params?.["pending"] === true) return false;
  return active.length === 0 || active[0] !== root.id;
}

/**
 * Every saved combination, as the run dialog lists them.
 *
 * A combination is a root and the chain beneath it — one branch (a file with its reshape, map and spectra),
 * not the whole subtree. The picked combination is shown as the picked branch; every other one follows the
 * room's live path when that path is within its root, else the first child at each level. A single, stable
 * chain each — so only the live steps read "on server", and a picked-off branch shows its own.
 */
export function combinationsOf({
  roots,
  active,
  pickedPath,
  sessions,
  saved,
}: CombinationsInput): RerunCombination[] {
  return roots.map((root) => {
    const picked = pickedPath !== undefined && pickedPath.length > 0 && pickedPath[0] === root.id;
    const path = picked ? pickedPath : chainPath(root, active);
    // The room's open sessions are live: a combination that is one of them reads "on server" in full —
    // unless it is the room's active one, which is diffed against `active` so a picked-off branch shows.
    const live = liveRootOf(root, active, sessions);
    const steps = rerunStepsOf({
      roots,
      path,
      active,
      live,
      // The saved steps belong to the picked branch: they are the pane's own configuration, so they are
      // attached to the picked combination only, never spread onto another root.
      ...(picked && saved !== undefined ? { saved } : {}),
    });
    return {
      rootId: root.id,
      label: root.label !== "" ? root.label : splitToolName(toolNameOf(root.action)).action,
      steps,
      stale: steps.some((one) => one.stale),
    };
  });
}

/** The single chain under a root: the room's live one when it is within the root, else the first children. */
function chainPath(root: NdmspcCombinationNode, active: string[]): string[] {
  const path = [root.id];
  if (active[0] === root.id) {
    let siblings = root.children;
    let followed = false;
    for (let depth = 1; depth < active.length; depth++) {
      const node = siblings.find((one) => one.id === active[depth]);
      if (node === undefined) break;
      path.push(node.id);
      siblings = node.children;
      followed = true;
    }
    if (followed) return path;
  }
  let siblings = root.children;
  while (siblings.length > 0) {
    const child = siblings[0];
    if (child === undefined) break;
    path.push(child.id);
    siblings = child.children;
  }
  return path;
}
