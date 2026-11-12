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
  /**
   * A short label shown **beside** the node, with an action a click on it carries out. It leaves the
   * row's own click alone, so an object can stay what it is (a tree that expands) and still offer a
   * second thing to do with it — open it in another tool, say.
   */
  badge?: NdmspcTreeBadge;
}

/** A small label a node carries beside it, and the action a click on that label carries out. */
export interface NdmspcTreeBadge {
  label: string;
  action: NdmspcRenderAction;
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
 * What makes two node lists the same tree, for a component that keeps the user's expansion.
 *
 * Only the **top-level** ids: a folder's children arriving (a lazy load) leaves this unchanged, so the
 * user's own open/closed choices survive it, while another file's listing — different keys at the top
 * — is a different tree and starts from its own shape. Comparing the array itself would not do: a host
 * that rebuilds the nodes on every render (the Inspector does) would reset the expansion each time.
 */
export function nodeShape(nodes: NdmspcTreeNode[]): string {
  return nodes.map((node) => node.id).join("\n");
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

/**
 * Whether every node that can be open is open — what makes the tree's single control read
 * "Collapse all" rather than "Expand all". A tree with nothing to open answers false, so it shows no
 * control at all.
 */
export function allOpen(tree: NdmspcTree, open: ReadonlySet<string>): boolean {
  const openable = defaultOpenIds(tree);
  if (openable.size === 0) return false;
  for (const id of openable) {
    if (!open.has(id)) return false;
  }
  return true;
}

/**
 * The selection with `id` added when it was not in it, and without it when it was — what a row press
 * means in a tree that picks several things at once. Order is kept (a host may show the picks in the
 * order they were made), and an id is never stored twice.
 */
export function togglePick(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id];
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
  const badge = readBadge(value["badge"]);
  if (badge !== undefined) node.badge = badge;
  return node;
}

/** Read a node's badge — a label and the action it carries out — or undefined. */
function readBadge(value: unknown): NdmspcTreeBadge | undefined {
  if (!isRecord(value)) return undefined;
  const label = value["label"];
  const action = readAction(value["action"]);
  if (typeof label !== "string" || label === "" || action === undefined) return undefined;
  return { label, action };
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
  // A root action starts a combination of its own: carried through so the caller can leave the
  // combination it was clicked in off the request (see `dispatchFieldAction`).
  if (value["root"] === true) action.root = true;
  // A tool may say its action's reply is worth waiting for however long it takes (`timeoutMs: 0`); the
  // number is carried through as it stands, so the caller decides what it means.
  if (typeof value["timeoutMs"] === "number") action.timeoutMs = value["timeoutMs"];
  return action;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
