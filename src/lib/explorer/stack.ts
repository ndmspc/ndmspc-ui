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
 * - With nothing picked at a level, its fields come from the action the tools allow next — the first
 *   one — filled with the server's live defaults, exactly as a form is opened today.
 * - With something picked, its fields are that node's own arguments: the element describes a step that
 *   exists rather than one about to be created.
 * - A level with neither a pick nor an allowed action ends the stack: nothing exists there, and nothing
 *   may be added.
 *
 * Picking in the element above re-scopes the level below, which is what lets the stack replace a tree
 * pane beside it.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../room/types";
import { defaultArguments, splitToolName } from "../tools";
import { childTools, rootTools, toolNameOf, withLiveDefaults } from "./actions";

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
}

/**
 * The stack of elements for a branch.
 *
 * @return One element per level, shallowest first. Empty when the room holds no combination and nothing
 *         may be started — a read-only link, or a group that is not a combination at all.
 */
export function stackOf({ roots, path, tools, workspace, readOnly }: StackInput): StackElement[] {
  const elements: StackElement[] = [];
  let parent: NdmspcCombinationNode | undefined;

  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    // What exists at this level: the room's combinations, or whatever hangs below the pick above.
    const siblings = depth === 0 ? roots : (parent?.children ?? []);
    const picked = depth < path.length ? siblings.find((one) => one.id === path[depth]) : undefined;

    // What may be added here: the first action the tools allow, unless this link may only read.
    let allowed: NdmspcMcpTool | undefined;
    if (!readOnly) {
      if (depth === 0) allowed = rootTools(tools)[0];
      else if (parent !== undefined) allowed = childTools(tools, parent.action)[0];
    }

    const action = picked?.action ?? (allowed === undefined ? undefined : actionOf(allowed));
    if (action === undefined) break; // nothing exists here, and nothing may be added

    const tool = tools.find((candidate) => candidate.name === toolNameOf(action));
    const schema =
      tool === undefined ? undefined : withLiveDefaults(tool.inputSchema, liveOf(tool, workspace));

    elements.push({
      depth,
      action,
      ...(tool === undefined ? {} : { tool }),
      ...(schema === undefined ? {} : { schema }),
      values: picked === undefined ? defaultArguments(schema) : paramsOf(picked),
      ...(picked?.state === undefined ? {} : { state: picked.state }),
      options: siblings.map(optionOf),
      nodeId: picked?.id ?? "",
    });

    // Only a pick has anything below it: an element describing a step that does not exist yet cannot
    // offer a level under itself.
    if (picked === undefined) break;
    parent = picked;
  }

  return elements;
}

/** A tool name's handler key (`ngnt_reshape` → `ngnt/reshape`) — what a node stores as its action. */
function actionOf(tool: NdmspcMcpTool): string {
  const { group, action } = splitToolName(tool.name);
  return group === "" ? action : `${group}/${action}`;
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

/** The live workspace schema for a tool's action. */
function liveOf(
  tool: NdmspcMcpTool,
  workspace: NdmspcWorkspace | null,
): Record<string, unknown> | undefined {
  return workspace?.properties?.[splitToolName(tool.name).action];
}
