/**
 * NDMSPC UI — the generic tree model.
 *
 * One shape for a nested structure a tool builds, drawn by two generic elements: the viewport's
 * `tree` renderer (a pad an object's `kind: "tree"` fills) and the Inspector's `format: "tree"` field
 * (a form field whose value is the picked node). The two differ only in what a click means — the
 * renderer forwards the node's `action`, the field sets its value to the node's `id` — so the model,
 * the validation and the flattening live here, shared.
 *
 * Nothing here knows about ROOT, pads or forms: it reads a nested `{ id, label, children, action }`
 * value and turns it into rows to draw.
 */
import type { NdmspcRenderAction } from "../viewport/types";

/** One node of a tree: a folder (with children) or a leaf. */
export interface NdmspcTreeNode {
  /** Stable identity within the tree; also the value a `format:"tree"` field emits. */
  id: string;
  /** What is shown. */
  label: string;
  /** Muted secondary text (a class name, a title). */
  detail?: string;
  /** Whether the node can be expanded. A node with `children` is expandable even when unset. */
  expandable?: boolean;
  /** Whether the children that exist have been loaded (false = load on expand). */
  loaded?: boolean;
  /** The children, once known. */
  children?: NdmspcTreeNode[];
  /** What a click in a renderer dispatches; ignored by a field. */
  action?: NdmspcRenderAction;
  /** What expanding a (childless) node dispatches to load its children. */
  loadAction?: NdmspcRenderAction;
}

/** A tree: an optional root name, and the top-level nodes. */
export interface NdmspcTree {
  root?: string;
  nodes: NdmspcTreeNode[];
}

/** A row of a flattened tree: the node, and how deep it sits. */
export interface TreeRow {
  node: NdmspcTreeNode;
  depth: number;
}

/**
 * Read an unknown value as a tree. Accepts the envelope's `{ root, nodes }` wrapper, a bare node
 * array (a field's `nodes`), and nothing else; malformed nodes are dropped rather than failing the
 * whole tree, so a tool that adds an unknown node kind degrades instead of disappearing.
 */
export function readTree(value: unknown): NdmspcTree | undefined {
  if (Array.isArray(value)) return { nodes: readNodes(value) };
  if (!isRecord(value)) return undefined;
  if (Array.isArray(value["nodes"])) {
    const root =
      typeof value["root"] === "string" && value["root"] !== "" ? value["root"] : undefined;
    return root === undefined
      ? { nodes: readNodes(value["nodes"]) }
      : { root, nodes: readNodes(value["nodes"]) };
  }
  return undefined;
}

/**
 * The tree a `format:"tree"` field picks from: the property's `nodes`, or a bare `items` array.
 */
export function nodesOf(property: Record<string, unknown>): NdmspcTreeNode[] {
  if (Array.isArray(property["nodes"])) return readNodes(property["nodes"]);
  const items = property["items"];
  if (Array.isArray(items)) return readNodes(items);
  if (isRecord(items) && Array.isArray(items["nodes"])) return readNodes(items["nodes"]);
  return [];
}

/**
 * Flatten a tree into the rows to draw, hiding the children of every node that is not open.
 * A node is drawn whatever its state; its children only when its id is in `open`.
 */
export function visibleRows(tree: NdmspcTree, open: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (nodes: NdmspcTreeNode[], depth: number): void => {
    for (const node of nodes) {
      rows.push({ node, depth });
      if (open.has(node.id) && node.children !== undefined) walk(node.children, depth + 1);
    }
  };
  walk(tree.nodes, 0);
  return rows;
}

/**
 * The nodes a tree should start expanded: every node that already has children, so a loaded tree
 * shows its shape at once.
 */
export function defaultOpenIds(tree: NdmspcTree): Set<string> {
  const ids = new Set<string>();
  const walk = (nodes: NdmspcTreeNode[]): void => {
    for (const node of nodes) {
      if (node.children !== undefined && node.children.length > 0) {
        ids.add(node.id);
        walk(node.children);
      }
    }
  };
  walk(tree.nodes);
  return ids;
}

/** Whether a node can be expanded: it says so, or it already carries children. */
export function isExpandable(node: NdmspcTreeNode): boolean {
  return node.expandable === true || (node.children !== undefined && node.children.length > 0);
}

/** Read a node list, dropping anything that is not a usable node. */
function readNodes(values: unknown[]): NdmspcTreeNode[] {
  const nodes: NdmspcTreeNode[] = [];
  for (const value of values) {
    const node = readNode(value);
    if (node !== undefined) nodes.push(node);
  }
  return nodes;
}

/** Read one node, or undefined when it is not one. */
function readNode(value: unknown): NdmspcTreeNode | undefined {
  if (!isRecord(value)) return undefined;
  const id = value["id"];
  if (typeof id !== "string" || id === "") return undefined;

  const node: NdmspcTreeNode = {
    id,
    label: typeof value["label"] === "string" && value["label"] !== "" ? value["label"] : id,
  };
  if (typeof value["detail"] === "string") node.detail = value["detail"];
  if (value["expandable"] === true) node.expandable = true;
  if (value["loaded"] === true) node.loaded = true;
  if (Array.isArray(value["children"])) node.children = readNodes(value["children"]);

  const action = readAction(value["action"]);
  if (action !== undefined) node.action = action;
  const loadAction = readAction(value["loadAction"]);
  if (loadAction !== undefined) node.loadAction = loadAction;
  return node;
}

/** Read an action in the shape the viewport carries out (`type: "http"`), or undefined. */
function readAction(value: unknown): NdmspcRenderAction | undefined {
  if (!isRecord(value)) return undefined;
  const method = value["method"];
  const path = value["path"];
  if (typeof method !== "string" || typeof path !== "string") return undefined;
  const action: NdmspcRenderAction = { type: "http", method, path };
  if (typeof value["contentType"] === "string") action.contentType = value["contentType"];
  if (isRecord(value["payload"])) action.payload = value["payload"];
  return action;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
