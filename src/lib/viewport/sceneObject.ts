/**
 * NDMSPC UI — the object a pad hands to the 3D scene.
 *
 * The pads feed NDMVR with a renderable's `nested` payload when the server sent one, else with the ROOT
 * object itself (unwrapping the `TList` a pad may carry). That is the "nested object" the viewer builds
 * its hierarchy from, so exporting it is how what the scene was given can be inspected outside the app.
 */

/** A renderable's value, parsed when it arrived as JSON text. */
function parsedValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** The object itself, with the `TList` a pad may carry unwrapped. */
function rootOf(parsed: unknown): unknown {
  if (parsed === null || typeof parsed !== "object") return parsed;
  const record = parsed as Record<string, unknown>;
  return record["_typename"] === "TList" && Array.isArray(record["arr"])
    ? record["arr"][0]
    : parsed;
}

/**
 * What a drawing says about itself — its reading, and the export when this envelope carries one.
 *
 * The server attaches all of it to a map's **first** layer: `nested` is the export the 3D view builds its
 * hierarchy from, `content` names the quantity its cells hold (`id`, or one of the tree's parameters), `errors`
 * says those cells are that quantity's errors rather than its values, and `generation` names the tree itself — the
 * reshape that built it. `nested` travels **only when the tree changed** (it is a big object), so a redraw of the
 * same tree carries the other three alone and a viewer goes on with the export it kept.
 */
export function sceneDrawing(
  value: unknown,
): { nested?: unknown; content?: string; errors?: boolean; generation?: number } | undefined {
  const root = rootOf(parsedValue(value));
  if (root === null || typeof root !== "object") return undefined;
  const record = root as Record<string, unknown>;
  const content = record["content"];
  const generation = record["generation"];
  return {
    nested: record["nested"],
    content: typeof content === "string" ? content : undefined,
    errors: record["errors"] === true,
    generation: typeof generation === "number" ? generation : undefined,
  };
}

/**
 * The tree a value carries, and what it was drawn for — or `undefined` when this envelope carries no export.
 *
 * Telling a tree apart from one of its layers keeps the scene the same whichever tab is showing.
 */
export function sceneTree(
  value: unknown,
): { nested: unknown; content?: string; errors?: boolean; generation?: number } | undefined {
  const drawing = sceneDrawing(value);
  if (drawing?.nested === undefined) return undefined;
  return { ...drawing, nested: drawing.nested };
}

/**
 * The nested export a value carries, or `undefined` when it carries none.
 *
 * The server attaches the tree to a map's **first** layer, so this is what tells a tree apart from one of its
 * layers: a pad that carries it hands the scene the tree, whichever tab is showing.
 */
export function sceneNested(value: unknown): unknown {
  return sceneTree(value)?.nested;
}

/** The object the 3D scene is given for a pad, from the renderable's own value. */
export function sceneExportObject(value: unknown): unknown {
  const nested = sceneNested(value);
  if (nested !== undefined) return nested;
  return rootOf(parsedValue(value));
}

/**
 * How many levels a nested export holds — the root plus its deepest chain of children.
 *
 * The painter draws one layer per level and takes a per-layer setting from `histogram.scale.layer`, so a caller
 * that means to shape the *upper* levels has to know how many of them there are. Branches of an export can end at
 * different depths, hence the maximum rather than the first chain's length.
 */
export function sceneTreeLevels(nested: unknown): number {
  if (nested === null || typeof nested !== "object") return 0;
  const children = (nested as Record<string, unknown>)["children"];
  const content =
    children !== null && typeof children === "object"
      ? (children as Record<string, unknown>)["content"]
      : undefined;
  if (!Array.isArray(content)) return 1;
  let deepest = 1;
  for (const child of content) {
    if (child === null || typeof child !== "object") continue;
    deepest = Math.max(deepest, 1 + sceneTreeLevels(child));
  }
  return deepest;
}

/**
 * Whether an export is a *nested drawing* — a tree with children, or one carrying parameter arrays.
 *
 * A mapping's export always carries `fArrays` (one per parameter), and one with more than one level carries
 * `children` as well. Either makes it something only NDMVR draws properly: JSROOT sees a histogram, not the
 * hierarchy or the arrays a mapping is read through.
 */
export function sceneIsNested(nested: unknown): boolean {
  if (nested === null || typeof nested !== "object") return false;
  const record = nested as Record<string, unknown>;
  for (const key of ["children", "fArrays"]) {
    const value = record[key];
    if (value !== undefined && value !== null) return true;
  }
  return false;
}

/** The file stem for an exported object: its ROOT name when it has one, else the fallback. */
export function sceneExportName(object: unknown, fallback: string): string {
  const name =
    object !== null && typeof object === "object"
      ? (object as { fName?: unknown }).fName
      : undefined;
  return typeof name === "string" && name.trim() !== ""
    ? name.trim().replace(/[^\w.-]+/g, "_")
    : fallback;
}
