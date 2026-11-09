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

/** The object the 3D scene is given for a pad, from the renderable's own value. */
export function sceneExportObject(value: unknown): unknown {
  const parsed = parsedValue(value);
  if (parsed === null || typeof parsed !== "object") return parsed;

  const record = parsed as Record<string, unknown>;
  const root =
    record["_typename"] === "TList" && Array.isArray(record["arr"]) ? record["arr"][0] : parsed;
  if (root === null || typeof root !== "object") return root;

  const nested = (root as Record<string, unknown>)["nested"];
  return nested ?? root;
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
