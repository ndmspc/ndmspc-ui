/**
 * NDMSPC UI — the `levels` value of a reshape.
 *
 * A levels argument is an array of arrays (`[[0],[1,2]]`): each inner array is the set of bins one
 * navigator level projects onto. The operations here are the legacy form's
 * (`app_old/components/forms/SidebarForm.tsx`, `ArrayOfArraysField` and its `cleanLevelsArray`), kept
 * apart from the component so they can be tested without a DOM.
 */

/** The most items a level may hold; the legacy's bound for integer levels. */
export const LEVELS_INTEGER_MAX_ITEMS = 3;
/** The bound for levels of anything else. */
export const LEVELS_MAX_ITEMS = 10;

/**
 * A bin nothing is chosen for yet: a row added to a levels field starts on it, so the form marks it rather
 * than picking an axis nobody asked for. It names no index — a reader that takes indices skips it — and
 * the editor shows it as "not chosen" (a red cross) until the user picks something.
 */
export const LEVELS_UNSET = -1;

/** A level: the bins one navigator level projects onto. */
export type Levels = number[][];

/**
 * How the bins of one level read: in the list's own order (`"list"`, the default), or in the order they
 * were picked (`"pick"`).
 */
export type LevelsOrder = "list" | "pick";

/** One bin as the editor reads it: an integer, or zero when it is not a number at all. */
export function toBin(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}

/**
 * Read a value as levels, dropping what the editor would not have made: absent items, and levels left
 * with nothing in them.
 */
export function toLevels(value: unknown): Levels {
  if (!Array.isArray(value)) return [];
  const levels: Levels = [];
  for (const level of value) {
    if (!Array.isArray(level)) continue;
    const items: number[] = [];
    for (const item of level) {
      if (item === undefined || item === null || item === "") continue;
      items.push(toBin(item));
    }
    if (items.length > 0) levels.push(items);
  }
  return levels;
}

/** Add a level, starting it with one bin — the value the caller gives, or not-chosen (see
 *  {@link LEVELS_UNSET}). */
export function addLevel(levels: Levels, value: number = 0): Levels {
  return [...levels, [value]];
}

/** Drop a level. */
export function removeLevel(levels: Levels, level: number): Levels {
  return toLevels(levels.filter((_, at) => at !== level));
}

/** Add a bin to a level, up to what the level may hold. */
export function addItem(
  levels: Levels,
  level: number,
  maxItems: number = LEVELS_MAX_ITEMS,
  value: number = 0,
): Levels {
  return toLevels(
    levels.map((items, at) =>
      at === level && items.length < maxItems ? [...items, value] : [...items],
    ),
  );
}

/** The first index nothing holds yet: what a new bin takes where the indices are **unique** across the
 *  levels (a navigator's axes are — one axis is one level's — while a projection's may repeat). */
export function freeIndex(levels: Levels): number {
  const used = new Set<number>();
  for (const level of levels) for (const item of level) used.add(item);
  let at = 0;
  while (used.has(at)) at++;
  return at;
}

/**
 * The levels with `taken` removed from every row but `keep` — what makes an index **unique** across the
 * rows: picking an axis for one level takes it off the others, as a navigator needs. A row left with
 * nothing goes, as the editor's own cleaning does.
 */
export function withoutTaken(levels: Levels, keep: number, taken: number[]): Levels {
  const off = new Set(taken);
  return toLevels(
    levels.map((items, at) => (at === keep ? items : items.filter((one) => !off.has(one)))),
  );
}

/** Drop a bin from a level; a level left with nothing goes too, as the legacy's cleaning did. */
export function removeItem(levels: Levels, level: number, item: number): Levels {
  return toLevels(
    levels.map((items, at) => (at === level ? items.filter((_, index) => index !== item) : items)),
  );
}

/** Set one bin. An unreadable entry reads as zero, as the legacy's `parseInt(...) || 0` did. */
export function setItem(levels: Levels, level: number, item: number, value: unknown): Levels {
  return levels.map((items, at) =>
    at === level ? items.map((current, index) => (index === item ? toBin(value) : current)) : items,
  );
}

/** How many bins a level of this property may hold: integers are bounded more tightly. */
export function maxItemsFor(property: Record<string, unknown>): number {
  const items = asObject(property["items"]);
  const inner = items === undefined ? undefined : asObject(items["items"]);
  return inner?.["type"] === "integer" ? LEVELS_INTEGER_MAX_ITEMS : LEVELS_MAX_ITEMS;
}

/**
 * The order a levels property asks its bins to read in (`order`): `"pick"` keeps the order the bins were
 * picked in, which becomes the order the projection's axes take; anything else is the list's own order.
 */
export function levelsOrderOf(property: Record<string, unknown>): LevelsOrder {
  return property["order"] === "pick" ? "pick" : "list";
}

/**
 * What one row's picked bins become, before they are written: the axes as they were picked or in the
 * list's order, bounded by what the level may hold.
 *
 * Two orders are the tool's to ask for. The list's (`"list"`) is what a navigator compares by, and what the
 * form has always sent; the pick's (`"pick"`) is what a tool that reads the row as a projection wants —
 * `[[0, 1, 2]]` picked as `1, 0, 2` is sent as `[[1, 0, 2]]`, so the histogram's axes follow the pick.
 */
export function toRow(picked: unknown[], order: LevelsOrder, maxItems: number): number[] {
  const bins = picked.map((one) => toBin(one));
  return (order === "pick" ? bins : bins.sort((left, right) => left - right)).slice(0, maxItems);
}

/**
 * The levels an object of `axisCount` axes can take: a bin naming an axis **it does not have** is dropped,
 * a level left with nothing goes with it, and a level is cut to `maxItems` bins.
 *
 * An index past the axes is not a choice any more. A step carried onto another file keeps the levels of the
 * one it was written for, so a two-axis file's `[[0, 1]]` would face a one-axis object as "Farm, 1" — a
 * name and a number that is no axis — and would be sent as an argument the tool cannot honour.
 */
export function clampLevels(levels: Levels, axisCount: number, maxItems: number): Levels {
  if (axisCount <= 0) return levels;
  const kept: Levels = [];
  for (const items of levels) {
    const inside = items.filter((one) => one >= 0 && one < axisCount).slice(0, maxItems);
    if (inside.length > 0) kept.push(inside);
  }
  return kept;
}

/** Whether a property is levels: an array whose items are arrays. */
export function isLevels(property: Record<string, unknown>): boolean {
  const items = asObject(property["items"]);
  return property["type"] === "array" && items !== undefined && items["type"] === "array";
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
