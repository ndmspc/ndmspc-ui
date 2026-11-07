/**
 * NDMSPC UI — reading the name and title a ROOT object carries.
 *
 * Kept apart from the renderer (`NamedRenderer.tsx`) so that file exports only a component: the
 * registry claims the object by its shape here (`namedOf`), and a module that exports both would break
 * React's fast refresh.
 */

/** The name and title of a `TNamed`, as `TBufferJSON` sends them. */
export interface NamedObject {
  type: string;
  name: string;
  title: string;
}

/**
 * The `TNamed` a value carries, or null when the value is something else. A `TNamed` has a name and a
 * title but nothing to draw, so jsroot refuses it with "cannot be shown with draw" — this is what lets
 * the pad print the two strings instead.
 */
export function namedOf(value: unknown): NamedObject | null {
  const record = asRecord(value);
  if (record === null || record["_typename"] !== "TNamed") return null;
  return { type: "TNamed", name: textOf(record["fName"]), title: textOf(record["fTitle"]) };
}

/**
 * Name and title of **any** object that carries them (a parsed jsroot object included). Used as the
 * fallback when jsroot refuses to draw an object: printing what it is beats printing the refusal.
 */
export function nameTitleOf(value: unknown): { name: string; title: string } | null {
  const record = asRecord(value);
  if (record === null) return null;
  const name = textOf(record["fName"]);
  const title = textOf(record["fTitle"]);
  if (name === "" && title === "") return null;
  return { name, title };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed.startsWith("{")) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
    return asRecord(parsed);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The JSON value a string carries — an object or an array — or null when it is not JSON. A title is
 * often plain prose; when a tool writes a JSON document into it, the pad can show the tree instead.
 */
export function jsonValueOf(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  return parsed;
}
