/**
 * NDMSPC UI — walking a JSON value for `JsonTree`.
 *
 * Kept apart from the component (`JsonTree.tsx`) so that file exports only a component: the tree's
 * "expand all" needs every expandable path, and this is what hands them over.
 */

/** One expandable node: the path its open state is keyed by, and how deep it sits. */
export interface BranchPath {
  path: string;
  depth: number;
}

/** Whether a value is something the tree can open (an object or an array). */
export function isBranchValue(value: unknown): boolean {
  return Array.isArray(value) || (typeof value === "object" && value !== null);
}

/**
 * Every expandable path of a value, root first. `path` is the same dotted key the tree uses: `""` for
 * the root, `"a"`, `"a.b"`, `"a.0"` below it. Leaves contribute nothing.
 */
export function branchPaths(
  value: unknown,
  path = "",
  depth = 0,
  out: BranchPath[] = [],
): BranchPath[] {
  if (!isBranchValue(value)) return out;
  out.push({ path, depth });
  const entries: Array<[string, unknown]> = Array.isArray(value)
    ? (value as unknown[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, unknown>);
  for (const [key, child] of entries) {
    branchPaths(child, path === "" ? key : `${path}.${key}`, depth + 1, out);
  }
  return out;
}

/** How many levels the tree opens by itself, so a payload shows its shape at once. */
export const INITIAL_OPEN_DEPTH = 2;
