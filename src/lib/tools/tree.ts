/**
 * NDMSPC UI — tool dependency tree.
 *
 * A tool declares what must have run before it (`dependsOn`), so a group is not a flat list but a
 * tree: the prerequisite is the parent and the tools that need it hang below. For `ngnt` that is
 *
 *   open
 *   └─ reshape
 *      └─ map
 *         ├─ spectra
 *         └─ point
 *
 * A tool with no in-group prerequisite (or whose prerequisite is outside the group) is a root, so a
 * group that declares no dependencies renders exactly as the flat list it used to be.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcToolEntry, NdmspcToolNode } from "./types";

/** Builds the dependency forest of one group's tools, in the order the server listed them. */
export function toolTree(entries: NdmspcToolEntry[]): NdmspcToolNode[] {
  const nodes = new Map<string, NdmspcToolNode>();
  for (const entry of entries) nodes.set(entry.tool.name, { entry, children: [] });

  // A tool's parent is the first of its prerequisites that is also in this group (a tool may declare
  // several; a tree needs one). A mis-declared cycle is broken here — the tool stays a root — so the
  // result is always a forest and every tool is reachable.
  const parentOf = new Map<string, string>();
  for (const entry of entries) {
    const parent = dependencyParent(entry.tool, nodes);
    if (parent === undefined || wouldCycle(entry.tool.name, parent, parentOf)) continue;
    parentOf.set(entry.tool.name, parent);
  }

  const roots: NdmspcToolNode[] = [];
  for (const entry of entries) {
    const node = nodes.get(entry.tool.name);
    if (node === undefined) continue;
    const parent = parentOf.get(entry.tool.name);
    if (parent === undefined) roots.push(node);
    else nodes.get(parent)?.children.push(node);
  }
  return roots;
}

/** The first of a tool's prerequisites that is also a tool of this group. */
function dependencyParent(
  tool: NdmspcMcpTool,
  nodes: Map<string, NdmspcToolNode>,
): string | undefined {
  for (const action of tool.dependsOn ?? []) {
    const name = action.replace(/\//g, "_");
    if (name !== tool.name && nodes.has(name)) return name;
  }
  return undefined;
}

/** Whether attaching `child` under `parent` would close a cycle in the parent chains. */
function wouldCycle(child: string, parent: string, parentOf: Map<string, string>): boolean {
  const seen = new Set<string>();
  let cursor: string | undefined = parent;
  while (cursor !== undefined && !seen.has(cursor)) {
    if (cursor === child) return true;
    seen.add(cursor);
    cursor = parentOf.get(cursor);
  }
  return false;
}
