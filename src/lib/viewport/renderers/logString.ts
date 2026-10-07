/**
 * NDMSPC UI — reading an `Ndmspc::NLogString`.
 *
 * Kept apart from the renderer (`LogStringRenderer.tsx`) so that file exports only a component: the
 * registry claims the object by its shape here (`logStringOf`), and a module that exports both would
 * break React's fast refresh.
 */

/** The fields of an `Ndmspc::NLogString`, as `TBufferJSON` sends them. */
export interface LogString {
  text: string;
  type: string;
}

/**
 * The `Ndmspc::NLogString` a value carries, or null when the value is something else. Read without
 * assuming a shape: anything that is not an object, or names another type, is not one. An empty
 * `fType` reads as plain text.
 */
export function logStringOf(value: unknown): LogString | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record["_typename"] !== "Ndmspc::NLogString") return null;
  const text = typeof record["fString"] === "string" ? record["fString"] : "";
  const type = typeof record["fType"] === "string" ? record["fType"].trim().toLowerCase() : "";
  return { text, type: type === "" ? "txt" : type };
}
