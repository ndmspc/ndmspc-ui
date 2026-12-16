/**
 * NDMSPC UI — the combination as a stack of elements.
 *
 * One element per level of the combination (`open` → `reshape` → `map` → …). An element is about one
 * level and carries two things: the fields of the step it describes, and **the configurations that
 * already exist at that level** — the tree's nodes, offered as a list, so a configuration used before
 * is picked rather than typed again.
 *
 * The rules are the point of the thing, so they live in one pure module rather than inside a component:
 *
 * - A level's options are the children of the node picked above it (the room's roots, at the first).
 * - With something picked, its fields are that node's own arguments: the element describes a step that
 *   exists rather than one about to be created.
 * - A level that does not exist yet is only shown when it is the branch's first (how a combination
 *   starts) or when `showNext` is set — the pane reveals it from the last step's **+** rather than
 *   appending it on its own, so a re-made branch does not show the step its predecessor had.
 * - With nothing picked at a shown level, its fields come from the action the tools allow next — the
 *   first one — filled with the server's live defaults, exactly as a form is opened today.
 * - A level with neither a pick nor an allowed action ends the stack: nothing exists there, and nothing
 *   may be added.
 *
 * Picking in the element above re-scopes the level below, which is what lets the stack replace a tree
 * pane beside it.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../room/types";
import { defaultArguments, liveDefaultsOf, splitToolName } from "../tools";
import { actionOfTool, childTools, rootTools, toolNameOf, withLiveDefaults } from "./actions";
import { groupOfAction } from "./group";
import { clampLevels, isLevels, maxItemsFor, toLevels } from "./levels";

/**
 * A guard, not a rule: a tree's depth is bounded by the nodes it holds, so this only keeps a malformed
 * one from spinning.
 */
const MAX_DEPTH = 32;

/** One configuration that exists at a level: a node, as the element's list shows it. */
export interface StackOption {
  /** The node's id — what picking this entry selects. */
  id: string;
  /** What the entry reads as: the node's own label, or its action's short name. */
  label: string;
  /** The node's arguments, loaded into the element's fields when it is picked. */
  params: Record<string, unknown>;
  /** Whether anything hangs below it, i.e. whether the level under it has options of its own. */
  hasChildren: boolean;
}

/** One level of the combination. */
export interface StackElement {
  /** The element's level, 0 being the first. */
  depth: number;
  /** The action this element is about, as a handler key (`ngnt/reshape`). */
  action: string;
  /** The tool that action belongs to, when the room declares it. */
  tool?: NdmspcMcpTool;
  /** The form schema: the tool's, with the server's live defaults merged in. */
  schema?: Record<string, unknown>;
  /** The fields' values: the picked node's arguments, else the action's defaults. */
  values: Record<string, unknown>;
  /** The picked node's own state (e.g. a drill-down point), when it has one. */
  state?: Record<string, unknown>;
  /** The configurations at this level, in the tree's order. */
  options: StackOption[];
  /** The picked option's id, or "" when this level describes a step not created yet. */
  nodeId: string;
  /**
   * Whether this level is a step the user **saved** in the pane but the room does not have yet: it
   * describes a step about to be created (its saved values), rather than one that exists or a fresh,
   * still-empty form.
   */
  draft?: boolean;
}

/**
 * A step the user saved in the pane but the room does not have yet — its action and the arguments it was
 * saved with. Saving holds the configuration on the client (a save does not run the step); the run dialog
 * then creates and runs the whole configured chain.
 */
export interface StackDraft {
  /** The action the saved step is about, as a handler key (`ngnt/reshape`). */
  action: string;
  /** The arguments the step was saved with. */
  values: Record<string, unknown>;
}

/** What a stack is describing: the room's tree, the branch picked in it, and what the tools allow. */
export interface StackInput {
  /** The tree's roots — the combinations the room holds, in creation order. */
  roots: NdmspcCombinationNode[];
  /** The picked node ids, root first: the branch the stack walks. */
  path: string[];
  /** The tools of the group being shown: what may follow what. */
  tools: NdmspcMcpTool[];
  /** The workspace schema the server republishes, which is where a form's live defaults come from. */
  workspace: NdmspcWorkspace | null;
  /** Whether this link may only read: it can add nothing, so an element only describes what exists. */
  readOnly: boolean;
  /**
   * Whether to append the next action's form below the deepest step that exists.
   *
   * Off by default: the pane shows the steps that exist on the branch and stops at the last one, and the
   * next step's form appears only when the user asks for it (the step's **+**). Otherwise a branch that
   * was just re-made would still show the step its predecessor had, as if it belonged to the new one.
   * The first level is always offered, since with nothing picked it is how a combination starts at all.
   */
  showNext?: boolean;
  /**
   * Steps the user saved in the pane, by level, that the room does not have yet.
   *
   * A save holds a step's configuration on the client rather than running it, so the pane has to show the
   * levels the user has saved past the last node that exists. They are rendered as drafts (marked), and a
   * level below the deepest one is a fresh form again.
   */
  saved?: Record<number, StackDraft>;
  /**
   * The action a fresh, not-yet-created level should describe, as a handler key (`browser/open`), when
   * the caller wants a specific tool's form rather than the first the tools allow. Used by the tutorial:
   * "open this tool's step". Ignored when the action is not one the tools allow there.
   */
  prefer?: string;
  /**
   * The values to open a fresh level with, when it describes the `prefer`red action: a tutorial's
   * declared arguments, merged over the action's own defaults. Ignored without `prefer`.
   */
  preferParams?: Record<string, unknown>;
}

/**
 * The stack of elements for a branch.
 *
 * @return One element per level, shallowest first. Empty when the room holds no combination and nothing
 *         may be started — a read-only link, or a group that is not a combination at all.
 */
export function stackOf({
  roots,
  path,
  tools,
  workspace,
  readOnly,
  showNext = false,
  saved = {},
  prefer,
  preferParams,
}: StackInput): StackElement[] {
  const elements: StackElement[] = [];
  let parent: NdmspcCombinationNode | undefined;
  // The action of the level above, so a level below a saved draft (which has no node) still knows what
  // may follow it.
  let parentAction: string | undefined;
  // The group this branch belongs to: its root's, which is the group the pane is showing. Every level
  // below is that group's - a step from another group is not a step of this combination.
  const branchGroup = roots.length > 0 ? groupOfAction(roots[0].action) : "";

  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    // With no session at all, there is nothing to build on: the room holds no root, and a root *is* a
    // session — so anything saved for a session that has since gone is not a step here. The first form
    // (the level that starts a session) is then the whole stack, rather than the first form followed by
    // the steps of a session nobody can be in any more.
    if (depth > 0 && roots.length === 0) break;
    // What exists at this level: the room's combinations, or whatever hangs below the pick above.
    const siblings = depth === 0 ? roots : (parent?.children ?? []);
    const picked = depth < path.length ? siblings.find((one) => one.id === path[depth]) : undefined;
    // A saved step for this level, when nothing exists there: the configuration the user is building up.
    const draft = picked === undefined ? saved[depth] : undefined;
    // Nothing exists here and nothing was saved here: only a fresh form the user asked for keeps going.
    if (picked === undefined && draft === undefined && depth > 0 && !showNext) break;

    // What may be added here: the first action the tools allow, unless this link may only read. A caller
    // may ask for a specific one (the tutorial's "open this tool's step"), when the tools allow it.
    let allowed: NdmspcMcpTool | undefined;
    let preferHere = false;
    if (!readOnly) {
      const candidates =
        depth === 0
          ? rootTools(tools)
          : parentAction === undefined
            ? []
            : childTools(tools, parentAction);
      const chosen = preferred(candidates, prefer);
      preferHere = chosen !== undefined;
      allowed = chosen ?? candidates[0];
    }

    // A caller that **seeds** a step — a run offering "open this file in another tool", a tour naming the
    // step and its arguments — asks for a *fresh* form carrying those values, not for the node this level
    // happens to be on: running that node again would send the arguments it was made with, so the offered
    // file would never be opened (and a re-run of the same step is not a new combination at all). The
    // level is the one the offered action may be added at; it just opens clean, with the seed on it.
    const seeded = preferHere && preferParams !== undefined;

    // A saved step is only a step of **this** branch when it acts in the branch's group. Drafts are
    // held per session, and a session can outlive the group it was made in (a tool switch keeps it), so
    // a draft saved under another group — `ndmspc/ml/export` left over from the ML pane — otherwise
    // rendered inside an ngnt branch as a step its tools cannot describe. The branch's group is the
    // root's, which is what the pane is showing.
    const draftHere =
      draft !== undefined &&
      draft.action !== undefined &&
      branchGroup !== "" &&
      groupOfAction(draft.action) === branchGroup
        ? draft
        : undefined;

    const action = seeded
      ? allowed === undefined
        ? undefined
        : actionOfTool(allowed)
      : (picked?.action ??
        draftHere?.action ??
        (allowed === undefined ? undefined : actionOfTool(allowed)));
    if (action === undefined) break; // nothing exists here, and nothing may be added

    const tool = tools.find((candidate) => candidate.name === toolNameOf(action));
    const schema =
      tool === undefined ? undefined : withLiveDefaults(tool.inputSchema, liveOf(tool, workspace));

    let values: Record<string, unknown>;
    if (seeded) values = { ...defaultArguments(schema), ...preferParams };
    else if (picked !== undefined) values = paramsOf(picked);
    // A held step keeps the configuration it was saved with — read against **this** level's schema, since
    // that is what it will be run against (see `carriedValues`).
    else if (draftHere !== undefined) values = carriedValues(schema, draftHere.values);
    // A fresh level always opens on the action's own defaults (the sample file an `open` takes, the bin
    // name a `reshape` starts on) — for every session, not only the first.
    else values = defaultArguments(schema);

    elements.push({
      depth,
      action,
      ...(tool === undefined ? {} : { tool }),
      ...(schema === undefined ? {} : { schema }),
      values,
      ...(seeded || picked?.state === undefined ? {} : { state: picked.state }),
      options: siblings.map(optionOf),
      nodeId: seeded ? "" : (picked?.id ?? ""),
      ...(draftHere === undefined || seeded ? {} : { draft: true }),
    });

    parentAction = action;
    parent = picked;
    // Only a pick has a level below it: a saved step or a fresh form is the branch's *next* step, and the
    // pane stops there — one stage at a time. Whatever is saved below it stays saved (and appears once
    // this step has run) so the branch is not walked all at once.
    if (picked === undefined || seeded) break;
  }

  return elements;
}

/** The node a branch reaches at `depth`, or undefined when the branch does not go that far. */
function nodeAt(
  roots: NdmspcCombinationNode[],
  path: string[],
  depth: number,
): NdmspcCombinationNode | undefined {
  let siblings = roots;
  let found: NdmspcCombinationNode | undefined;
  for (let level = 0; level <= depth; level++) {
    found = siblings.find((one) => one.id === path[level]);
    if (found === undefined) return undefined;
    siblings = found.children;
  }
  return found;
}

/**
 * The chain below a branch point, carried into the branch that replaced it.
 *
 * A run that lands on a new node — changed arguments make a sibling — leaves the new node with an empty
 * subtree, and the branch the user had below the old node would be lost. Its chain is carried over as
 * saved steps instead, so a step like `map` reappears under the new `reshape` with the arguments it had,
 * ready to run again rather than to be re-entered. The chain follows the old branch's own picks, or the
 * first child where the old branch did not go that far.
 *
 * Only the levels the run did **not** create are carried: a run that replays `map` too has already made
 * that step on the new branch, and a saved step for it would shadow the node that exists — `rerunStepsOf`
 * reads any saved level as "run this again", so the step would be listed stale and preselected for ever,
 * and the user would be asked to rerun what had just run.
 *
 * @return The carried steps, keyed by level. Empty when the run only extended the branch (nothing was
 *         replaced) or the branch point resolves to no node.
 */
export function carriedDrafts(
  roots: NdmspcCombinationNode[],
  prev: string[],
  next: string[],
): Record<number, StackDraft> {
  const carried: Record<number, StackDraft> = {};
  let diverge = 0;
  while (diverge < next.length && diverge < prev.length && next[diverge] === prev[diverge])
    diverge++;
  if (diverge >= prev.length) return carried; // the run extended the branch; nothing was replaced
  let parent = nodeAt(roots, prev, diverge);
  for (let depth = diverge + 1; parent !== undefined; depth++) {
    const wanted = prev[depth];
    const child = parent.children.find((one) => one.id === wanted) ?? parent.children[0];
    if (child === undefined) break;
    // The run reached this level itself, so the step exists on the new branch: carrying it would shadow it.
    if (depth < next.length) {
      parent = child;
      continue;
    }
    carried[depth] = { action: child.action, values: { ...(child.params ?? {}) } };
    parent = child;
  }
  return carried;
}

/** The candidate whose action the caller asked for (`prefer`), when it is among them. */
function preferred(
  candidates: NdmspcMcpTool[],
  prefer: string | undefined,
): NdmspcMcpTool | undefined {
  if (prefer === undefined || prefer === "") return undefined;
  return candidates.find((tool) => actionOfTool(tool) === prefer);
}

/** A node as one of a level's options. */
function optionOf(node: NdmspcCombinationNode): StackOption {
  return {
    id: node.id,
    label: node.label !== "" ? node.label : splitToolName(toolNameOf(node.action)).action,
    params: paramsOf(node),
    hasChildren: node.children.length > 0,
  };
}

/** A node's arguments, as its element's fields hold them. */
function paramsOf(node: NdmspcCombinationNode): Record<string, unknown> {
  return { ...(node.params ?? {}) };
}

/**
 * A held step's arguments, read against the schema of the level it is carried **onto** — which is what it
 * will be run against:
 *
 * - a field whose default is the room's data (`liveDefault`) takes the live default: that value was the
 *   answer of the moment, not a choice, so an `export` carried under a re-run `subscribe` starts on the new
 *   predicate's axes rather than the old one's;
 * - a `levels` field is cut to the axes this object actually has: carried from a file with more axes it
 *   would keep an index that names none, so the row would read "Farm, 1" and the tool would be sent an axis
 *   it does not have.
 *
 * Derived on every build, never written back: a schema that arrives late is corrected by the next build
 * instead of leaving the held step damaged.
 */
function carriedValues(
  schema: Record<string, unknown> | undefined,
  saved: Record<string, unknown>,
): Record<string, unknown> {
  const carried = { ...saved };
  for (const [key, value] of Object.entries(liveDefaultsOf(schema))) carried[key] = value;
  const properties = schema?.["properties"];
  if (typeof properties !== "object" || properties === null) return carried;
  for (const [key, value] of Object.entries(properties as Record<string, unknown>)) {
    const property = asRecord(value);
    if (property === undefined || !isLevels(property) || carried[key] === undefined) continue;
    const axes = axisLabelsOf(property).length;
    if (axes === 0) continue;
    carried[key] = clampLevels(toLevels(carried[key]), axes, maxItemsFor(property), property);
  }
  return carried;
}

/** A plain object, or undefined. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** The axis names a levels property declares (`axisLabels`, one per axis), or none. */
function axisLabelsOf(property: Record<string, unknown>): string[] {
  const labels = property["axisLabels"];
  return Array.isArray(labels)
    ? labels.filter((one): one is string => typeof one === "string")
    : [];
}

/** The live workspace schema for a tool's action. */
function liveOf(
  tool: NdmspcMcpTool,
  workspace: NdmspcWorkspace | null,
): Record<string, unknown> | undefined {
  if (workspace === null || workspace === undefined) return undefined;
  // A workspace is **one group's** — it says which — and its schemas are keyed by the action's short name.
  // Two groups may publish the same short key (`alpha/open`, `beta/open`), so without this check the form
  // of one group borrowed the other's live fields: one group's `open` came back carrying the other's
  // connection fields, because that group had published an `open` last.
  const group = groupOfAction(actionOfTool(tool));
  if (
    workspace.group !== undefined &&
    workspace.group !== "" &&
    group !== "" &&
    workspace.group !== group
  ) {
    return undefined;
  }
  return workspace.properties?.[splitToolName(tool.name).action];
}
