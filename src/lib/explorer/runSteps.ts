/**
 * NDMSPC UI — running a branch's steps, in order.
 *
 * Two surfaces run a combination: the run dialog (its Execute) and the combination pane (its Save & Run,
 * over the steps the user checked). Both send the same thing — each step's arguments, with the branch it
 * hangs on as `path` — and both have to read back where the run landed rather than assume it, since a
 * step whose arguments changed lands on a sibling. The loop is here, kept apart from either surface, so
 * the two cannot drift.
 *
 * The rules it holds:
 *
 * - Only the **checked** steps run, shallowest first.
 * - The trail is seeded from the nodes above the first checked step: a step reruns against the branch
 *   that exists, not against nothing.
 * - A step's arguments are what the caller says they are now (the pane's live form), else the ones it
 *   was stored with.
 * - The first refusal or failure stops everything: a step that did not run cannot have the ones below it
 *   run against it, so the answer names the reason and no path.
 */
import { messageOf } from "../tools";
import { createdPathOf, failureOf, toolNameOf } from "./actions";
import type { RerunStep } from "./rerun";

/** What a run is dispatched over, and what it reports back as it goes. */
export interface RunInput {
  /** Invokes a tool over the room's session. */
  invoke: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  /** The branch's steps, shallowest first (see `rerunStepsOf`). */
  steps: RerunStep[];
  /** The depths to run. */
  selected: ReadonlySet<number>;
  /**
   * A step's arguments as they stand now — the form the user has filled in, when the caller holds one.
   * Without it (or without an answer for a step) the step's stored arguments are sent.
   */
  argsOf?: (step: RerunStep) => Record<string, unknown> | undefined;
  /** Called with the depth about to be sent, so a caller can show which step is running. */
  onStep?: (depth: number) => void;
  /** Called with the depth and the reply it got, so a caller can show what came back. */
  onReply?: (depth: number, reply: unknown) => void;
}

/** How a run went: whether it finished, why not, and the deepest path it resolved to. */
export interface RunOutcome {
  /** Whether every checked step ran. */
  ok: boolean;
  /** The room's own reason for stopping, or "" when nothing stopped it. */
  failure: string;
  /**
   * The deepest node the run created or refreshed, empty when nothing ran. A caller uses it to land the
   * pane on what the run made (and move on to the step after it).
   */
  ranTo: string[];
}

/**
 * Run the checked steps of a branch, in order, stopping at the first refusal or failure.
 *
 * The parent path is read back from each reply rather than assumed, since a branch's steps are created by
 * this same run; the steps above the first checked one are seeded from the nodes that already exist.
 */
export async function runSteps({
  invoke,
  steps,
  selected,
  argsOf,
  onStep,
  onReply,
}: RunInput): Promise<RunOutcome> {
  // The first checked step: the ones above it are not run, so they seed the trail instead.
  const first = steps.findIndex((one) => selected.has(one.depth));
  if (first === -1) return { ok: true, failure: "", ranTo: [] };
  const trail: string[] = [];
  for (let depth = 0; depth < first; depth++) {
    const nodeId = steps[depth]?.nodeId ?? "";
    if (nodeId === "") break;
    trail.push(nodeId);
  }
  for (let index = first; index < steps.length; index++) {
    const step = steps[index];
    if (step === undefined || !selected.has(step.depth)) continue;
    onStep?.(step.depth);
    // What this step hangs on: the branch the run has resolved so far. A step in between that was skipped
    // (one with nothing to run) leaves the trail short of this step's level, so the rest is read off the
    // steps themselves — they are the branch, whether or not each of them was sent.
    const parent = trail.slice(0, step.depth);
    for (let depth = parent.length; depth < step.depth; depth++) {
      const nodeId = steps[depth]?.nodeId ?? "";
      if (nodeId === "") break;
      parent.push(nodeId);
    }
    const values = argsOf?.(step) ?? step.params;
    const args = parent.length === 0 ? { ...values } : { ...values, path: parent };
    let reply: unknown;
    try {
      reply = await invoke(toolNameOf(step.action), args);
    } catch (reason: unknown) {
      // The reason is handed on as the step's reply, so a caller's response view says why it stopped
      // rather than showing nothing where the answer would be.
      onReply?.(step.depth, messageOf(reason));
      return { ok: false, failure: messageOf(reason), ranTo: [] };
    }
    onReply?.(step.depth, reply);
    const failure = failureOf(reply);
    if (failure !== "") return { ok: false, failure, ranTo: [] };
    // Where the run landed: the path the room resolved (a changed argument makes a sibling), or — when
    // the reply names none — the node this step already is. Either way the step below is sent against
    // what exists, so a chain does not break on a reply that answers with no path.
    const created = createdPathOf(reply);
    if (created !== undefined) {
      trail.length = 0;
      trail.push(...created);
    } else if (step.nodeId !== "") {
      // The trail is the branch down to this step; a shorter one only means the steps above it were not
      // resolved, in which case the ones below still hang off this node.
      trail.length = Math.min(trail.length, step.depth);
      trail.push(step.nodeId);
    }
  }
  return { ok: true, failure: "", ranTo: [...trail] };
}
