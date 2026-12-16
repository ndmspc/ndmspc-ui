/**
 * NDMSPC UI — the `levels` value of a reshape.
 *
 * A levels argument is an array of arrays (`[[0],[1,2]]`): each inner array is the set of bins one
 * navigator level projects onto. The operations here are the legacy form's
 * (`app_old/components/forms/SidebarForm.tsx`, `ArrayOfArraysField` and its `cleanLevelsArray`), kept
 * apart from the component so they can be tested without a DOM.
 *
 * A row may also be an **object**: `{"bins": [0, 1], "stats": ["mean"]}`. That is how a tool asks a row
 * to carry more than its bins — `ndmspc/prom/export`'s projections keep the histogram statistics each
 * one records. The bins always stay in `bins`, so every helper here reads them the same way whether the
 * row is the plain array or the object; the object form appears only when a property declares
 * `rowMenu` **and** the user has chosen something other than the default (see {@link withRowExtra}).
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

/** A row the tool lets carry more than its bins: the bins under `bins`, and whatever the row's menu writes
 *  beside them (a projection's `stats`, say). */
export interface LevelsRowObject {
  bins: number[];
  [key: string]: unknown;
}

/** One level: the bins one navigator level projects onto, or that plus what its row carries. */
export type LevelRow = number[] | LevelsRowObject;
export type Levels = LevelRow[];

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

/** Whether a row is the object form (a tool's `rowMenu` has written something into it). */
export function isRowObject(row: LevelRow): row is LevelsRowObject {
  return !Array.isArray(row);
}

/** A row's bins, whichever form it takes — the one place the two shapes meet. */
export function binsOf(row: LevelRow): number[] {
  return Array.isArray(row) ? row : row.bins;
}

/** A row with its bins replaced, keeping what the row carries (and staying a plain array if it was one). */
function withBins(row: LevelRow, bins: number[]): LevelRow {
  return Array.isArray(row) ? bins : { ...row, bins };
}

/**
 * Read a value as levels, dropping what the editor would not have made: absent items, and levels left
 * with nothing in them.
 *
 * A row may be the object form: an object is read from its `bins` array, and anything else it carries is
 * kept as it came, so a statistics selection survives the round trip through `toLevels`.
 */
export function toLevels(value: unknown): Levels {
  if (!Array.isArray(value)) return [];
  const levels: Levels = [];
  for (const level of value) {
    const object = asObject(level);
    const bins = object === undefined ? level : object["bins"];
    if (!Array.isArray(bins)) continue;
    const items: number[] = [];
    for (const item of bins) {
      if (item === undefined || item === null || item === "") continue;
      items.push(toBin(item));
    }
    if (items.length === 0) continue;
    levels.push(
      object === undefined || !Array.isArray(object["bins"]) ? items : { ...object, bins: items },
    );
  }
  return levels;
}

/** Add a level, starting it with one bin — the value the caller gives, or not-chosen (see
 *  {@link LEVELS_UNSET}). A new row is the plain array; the object form appears once its menu is used. */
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
    levels.map((row, at) => {
      const items = binsOf(row);
      return at === level && items.length < maxItems ? withBins(row, [...items, value]) : row;
    }),
  );
}

/** The first index nothing holds yet: what a new bin takes where the indices are **unique** across the
 *  levels (a navigator's axes are — one axis is one level's — while a projection's may repeat). */
export function freeIndex(levels: Levels): number {
  const used = new Set<number>();
  for (const row of levels) for (const item of binsOf(row)) used.add(item);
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
    levels.map((row, at) =>
      at === keep
        ? row
        : withBins(
            row,
            binsOf(row).filter((one) => !off.has(one)),
          ),
    ),
  );
}

/** Drop a bin from a level; a level left with nothing goes too, as the legacy's cleaning did. */
export function removeItem(levels: Levels, level: number, item: number): Levels {
  return toLevels(
    levels.map((row, at) =>
      at === level
        ? withBins(
            row,
            binsOf(row).filter((_, index) => index !== item),
          )
        : row,
    ),
  );
}

/** Set one bin. An unreadable entry reads as zero, as the legacy's `parseInt(...) || 0` did. */
export function setItem(levels: Levels, level: number, item: number, value: unknown): Levels {
  return levels.map((row, at) =>
    at === level
      ? withBins(
          row,
          binsOf(row).map((current, index) => (index === item ? toBin(value) : current)),
        )
      : row,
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
 *
 * A {@link LEVELS_UNSET} bin is **not** out of range: it is a row that has not been filled in yet, which
 * the editor draws as "not chosen" so the user can pick. Dropping it would delete a row the instant the
 * user asked for one — the `+` of a levels field whose rows are not unique (a projection's) would do
 * nothing at all.
 *
 * A row's `rowMenu` selection is filtered to the menu's own enum when the property declares one, so a
 * statistic a tool no longer offers is dropped rather than sent under a name it does not know.
 */
export function clampLevels(
  levels: Levels,
  axisCount: number,
  maxItems: number,
  property?: Record<string, unknown>,
): Levels {
  if (axisCount <= 0) return levels;
  const menu = property === undefined ? undefined : rowMenuOf(property);
  const kept: Levels = [];
  for (const row of levels) {
    const inside = binsOf(row)
      .filter((one) => one === LEVELS_UNSET || (one >= 0 && one < axisCount))
      .slice(0, maxItems);
    if (inside.length === 0) continue;
    if (!isRowObject(row) || menu === undefined) {
      // A plain row keeps no extras; an object row with no menu to read is flattened back to its bins.
      kept.push(inside);
      continue;
    }
    const offered = offeredOf(menu);
    const value = row[menu.key];
    const { [menu.key]: _selection, ...beside } = row;
    // `beside` is everything the row carries **except** the menu's own selection, `bins` among it.
    const rest = { ...beside, bins: inside };
    const plain = Object.keys(beside).filter((one) => one !== "bins").length === 0;
    if (!Array.isArray(value)) {
      kept.push(plain ? inside : rest);
      continue;
    }
    const filtered = value
      .filter((one): one is string => typeof one === "string")
      .filter((one) => offered === undefined || offered.includes(one));
    // Nothing the menu still offers: the selection goes rather than an empty array pretending it survived,
    // and a row with nothing else left reads as the plain array it started as.
    if (filtered.length === 0) kept.push(plain ? inside : rest);
    else kept.push({ ...rest, [menu.key]: filtered });
  }
  return kept;
}

/** The `rowMenu` a levels property declares: what a row may carry beside its bins. */
export interface LevelsRowMenu {
  /** The row member the menu writes (`stats`). */
  key: string;
  /** The row member the bins stay under once the row is an object (`bins`). */
  binsKey: string;
  title: string;
  description: string;
  /** The choices, when the menu names them. */
  enum?: string[];
  /**
   * Choices the tool marks **unavailable** before `minItems` bins are in the row — the property's own
   * words, so the editor needs to know nothing about what they mean. A projection's `mean` is only
   * meaningful on a one-axis histogram, so its tool says so here rather than the editor guessing.
   */
  needsBins?: { items: string[]; minItems: number };
  /** What a row carries when the user has not changed anything. */
  default: unknown[];
}

/** The `rowMenu` a levels property declares, or undefined when a row carries nothing but its bins. */
export function rowMenuOf(property: Record<string, unknown>): LevelsRowMenu | undefined {
  const menu = asObject(property["rowMenu"]);
  if (menu === undefined || typeof menu["key"] !== "string") return undefined;
  const items = asObject(menu["items"]);
  const choices = items?.["enum"];
  const fallback = menu["default"];
  const needs = asObject(menu["needsBins"]);
  const needsItems = needs?.["items"];
  const needsMin = needs?.["minItems"];
  return {
    key: menu["key"],
    binsKey: typeof menu["binsKey"] === "string" ? menu["binsKey"] : "bins",
    title: typeof menu["title"] === "string" ? menu["title"] : menu["key"],
    description: typeof menu["description"] === "string" ? menu["description"] : "",
    ...(Array.isArray(choices)
      ? { enum: choices.filter((one): one is string => typeof one === "string") }
      : {}),
    ...(Array.isArray(needsItems) && typeof needsMin === "number"
      ? {
          needsBins: {
            items: needsItems.filter((one): one is string => typeof one === "string"),
            minItems: needsMin,
          },
        }
      : {}),
    default: Array.isArray(fallback) ? fallback : [],
  };
}

/**
 * The choices a menu cannot offer for a row of `bins` bins — what the property's `needsBins` says. Empty
 * when the property names none, so an editor that does not opt in greys nothing.
 */
export function unavailableChoices(menu: LevelsRowMenu, bins: number): string[] {
  const needs = menu.needsBins;
  if (needs === undefined || bins >= needs.minItems) return [];
  return needs.items;
}

/** The choices a menu offers, or undefined when it names none. */
function offeredOf(menu: LevelsRowMenu): string[] | undefined {
  return menu.enum;
}

/** What one row carries under the menu's key: the row's own selection, or the menu's default. */
export function rowExtra(menu: LevelsRowMenu, row: LevelRow): string[] {
  const value = isRowObject(row) ? row[menu.key] : undefined;
  if (Array.isArray(value)) return value.filter((one): one is string => typeof one === "string");
  return menu.default.filter((one): one is string => typeof one === "string");
}

/**
 * The levels with one row's menu selection set. Taking the selection back to the menu's **default** returns
 * the row to the plain array, so a row nobody changed is written exactly as it always was — which is what
 * keeps the object form out of every value that does not need it.
 */
export function withRowExtra(
  menu: LevelsRowMenu,
  levels: Levels,
  level: number,
  value: unknown[],
): Levels {
  const same = sameExtra(value, menu.default);
  return levels.map((row, at): LevelRow => {
    if (at !== level) return row;
    if (same) {
      if (!isRowObject(row)) return row;
      const { [menu.key]: _dropped, ...rest } = row;
      // Nothing but the bins left: the row is the plain array it started as.
      return Object.keys(rest).filter((one) => one !== "bins").length === 0
        ? binsOf(row)
        : { ...rest, bins: binsOf(row) };
    }
    return isRowObject(row)
      ? { ...row, [menu.key]: value }
      : { bins: binsOf(row), [menu.key]: value };
  });
}

/** Whether a row carries something other than the menu's default — what draws the "changed" dot. */
export function rowIsChanged(menu: LevelsRowMenu, row: LevelRow): boolean {
  if (!isRowObject(row)) return false;
  const value = row[menu.key];
  if (!Array.isArray(value)) return false;
  return !sameExtra(value, menu.default);
}

/** Whether two selections are the same, element by element. */
function sameExtra(left: unknown[], right: unknown[]): boolean {
  return left.length === right.length && left.every((one, index) => one === right[index]);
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
