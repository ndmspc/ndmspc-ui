/**
 * NDMSPC UI — the parts of a `YYYY-MM-DDTHH:MM` value.
 *
 * Kept apart from `DateTimeInput.tsx` so that file exports only a component (React's fast refresh
 * requires it): the halves, the edits that keep the other half, and the calendar arithmetic its popover
 * draws with.
 *
 * Everything is local time and plain strings — a tool reads the same `YYYY-MM-DDTHH:MM` its schema asked
 * for, and nothing here knows about time zones or ISO variants beyond that shape.
 */

/** Two digits, zero padded. */
function two(value: number): string {
  return String(value).padStart(2, "0");
}

/** A `Date` as `YYYY-MM-DD`. */
function dateText(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Today as `YYYY-MM-DD`, in local time. */
export function today(): string {
  return dateText(new Date());
}

/** Now as `YYYY-MM-DDTHH:MM`, in local time. */
export function nowValue(): string {
  const now = new Date();
  return `${dateText(now)}T${two(now.getHours())}:${two(now.getMinutes())}`;
}

/** The date half of a value (`YYYY-MM-DD`), or "". */
export function datePart(value: string): string {
  const text = value.trim().replace(" ", "T");
  return text.length >= 10 ? text.slice(0, 10) : "";
}

/** The time half of a value (`HH:MM`), or "". */
export function timePart(value: string): string {
  const text = value.trim().replace(" ", "T");
  return text.length >= 16 ? text.slice(11, 16) : "";
}

/** The value with its date replaced, keeping the time. */
export function withDate(value: string, date: string): string {
  const time = timePart(value) || "00:00";
  return date === "" ? "" : `${date}T${time}`;
}

/** The value with its time replaced, keeping the date (today when none was picked). */
export function withTime(value: string, time: string): string {
  const date = datePart(value) || today();
  return time === "" ? "" : `${date}T${time}`;
}

/** What the picker's button reads: `2026-11-10 19:05`, or "" when nothing is picked. */
export function displayDateTime(value: string): string {
  const date = datePart(value);
  const time = timePart(value);
  if (date === "") return "";
  return time === "" ? date : `${date} ${time}`;
}

/** The month (`YYYY-MM`) a value falls in, or the current one. */
export function monthOf(value: string): string {
  const date = datePart(value);
  return date === "" ? today().slice(0, 7) : date.slice(0, 7);
}

/** A month (`YYYY-MM`) moved by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number);
  const moved = new Date(year ?? 1970, (index ?? 1) - 1 + delta, 1);
  return `${moved.getFullYear()}-${two(moved.getMonth() + 1)}`;
}

/** A month (`YYYY-MM`) as a person reads it: "November 2026". */
export function monthLabel(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Date(year ?? 1970, (index ?? 1) - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

/**
 * The cells of a month's grid, Monday first: `null` for the blank cells before the first day, then
 * `YYYY-MM-DD` for each day (padded out to whole weeks).
 */
export function monthCells(month: string): (string | null)[] {
  const [year, index] = month.split("-").map(Number);
  const first = new Date(year ?? 1970, (index ?? 1) - 1, 1);
  const days = new Date(year ?? 1970, index ?? 1, 0).getDate();

  const cells: (string | null)[] = [];
  // `getDay()` is Sunday-first; the grid reads Monday-first.
  for (let blank = 0; blank < (first.getDay() + 6) % 7; ++blank) cells.push(null);
  for (let day = 1; day <= days; ++day) cells.push(`${month}-${two(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** A value (`YYYY-MM-DDTHH:MM`) moved by `seconds`, in local time ("" stays ""). */
export function shiftValue(value: string, seconds: number): string {
  const date = datePart(value);
  if (date === "") return "";
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = (timePart(value) || "00:00").split(":").map(Number);

  const moved = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, hours ?? 0, minutes ?? 0);
  moved.setTime(moved.getTime() + seconds * 1000);
  return `${dateText(moved)}T${two(moved.getHours())}:${two(moved.getMinutes())}`;
}
