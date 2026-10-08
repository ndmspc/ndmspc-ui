/**
 * NDMSPC UI — first-access memory.
 *
 * Whether the tour has been seen, per browser. Kept in `localStorage` under a
 * versioned key, so re-authoring the tour (a new version) shows it again to
 * everyone — including the people who skipped the old one.
 *
 * The storage read is a bare call inside `try`, with the branch outside it,
 * because the library's React Compiler rejects a value block inside a `try` —
 * the same shape the room's own storage helpers use.
 */
const KEY_PREFIX = "ndmspc:tour:";

/** The key a version is remembered under. */
function keyFor(version: number): string {
  return `${KEY_PREFIX}${version}:done`;
}

/** Whether this browser has finished (or skipped) the given tour version. */
export function tourSeen(version = 1): boolean {
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(keyFor(version));
  } catch {
    value = null;
  }
  return value === "1";
}

/** Remembers that this browser has finished (or skipped) the tour. */
export function markTourSeen(version = 1): void {
  try {
    window.localStorage.setItem(keyFor(version), "1");
  } catch {
    // Storage unavailable (a private window): the tour simply shows again next time.
  }
}
