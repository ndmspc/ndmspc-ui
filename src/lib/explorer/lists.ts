/**
 * NDMSPC UI — a flat list of scalars (a `point`, a list of names).
 *
 * The sibling of `./levels`: the operations an editor needs and its normalization, kept pure so they
 * can be tested without a DOM. An array that carries `enum` options is a multi-select instead; this is
 * for the arrays a schema declares with a plain element type.
 */

/** One entry: what a list of strings or numbers holds. */
export type ListItem = string | number;

/** The element type of a list, as the schema declares it. */
export type ItemType = "string" | "number" | "integer";

/** Whether a property is a flat list: an array whose items are not themselves arrays. */
export function isList(property: Record<string, unknown>): boolean {
  const items = asObject(property["items"]);
  return property["type"] === "array" && items !== undefined && items["type"] !== "array";
}

/** A property's element type, defaulting to a string. */
export function itemTypeOf(property: Record<string, unknown>): ItemType {
  const items = asObject(property["items"]);
  const type = items === undefined ? undefined : items["type"];
  return type === "number" || type === "integer" ? type : "string";
}

/** Read a value as a list, dropping what the editor would not have made. */
export function toList(value: unknown, type: ItemType): ListItem[] {
  if (!Array.isArray(value)) return [];
  const out: ListItem[] = [];
  for (const item of value) {
    if (item === undefined || item === null) continue;
    if (type === "string") out.push(typeof item === "string" ? item : String(item));
    else out.push(toNumber(item));
  }
  return out;
}

/** Add an empty entry. */
export function addItem(list: ListItem[], type: ItemType): ListItem[] {
  return [...list, type === "string" ? "" : 0];
}

/** Drop an entry. */
export function removeItem(list: ListItem[], index: number): ListItem[] {
  return list.filter((_, at) => at !== index);
}

/** Set one entry. An unreadable number reads as zero, as the legacy's `parseInt(...) || 0` did. */
export function setItem(
  list: ListItem[],
  index: number,
  value: unknown,
  type: ItemType,
): ListItem[] {
  return list.map((current, at) =>
    at === index ? (type === "string" ? String(value ?? "") : toNumber(value)) : current,
  );
}

function toNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
