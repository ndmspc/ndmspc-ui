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

/** The key the Help panel's tip is remembered under. */
const HELP_TIP_KEY = `${KEY_PREFIX}help-tip:done`;

/**
 * Whether this browser has read the tip that each tool has a tour of its own. It is shown once with an
 * eye on it (a badge and a tint) and plainly afterwards, so it can be noticed the first time without
 * becoming something to notice every time.
 */
export function helpTipSeen(): boolean {
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(HELP_TIP_KEY);
  } catch {
    value = null;
  }
  return value === "1";
}

/** Remembers that the tip has been read. */
export function markHelpTipSeen(): void {
  try {
    window.localStorage.setItem(HELP_TIP_KEY, "1");
  } catch {
    // Storage unavailable: the tip simply keeps its emphasis next time.
  }
}

/** The key the one-time Help pointer (after the workflow tour is skipped) is remembered under. */
const HELP_POINTER_KEY = `${KEY_PREFIX}help-pointer:done`;

/**
 * Whether this browser has already been pointed at Help. Shown once, right after someone skips the
 * workflow tour, so it tells them where the tour lives without becoming a fixture.
 */
export function helpPointerSeen(): boolean {
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(HELP_POINTER_KEY);
  } catch {
    value = null;
  }
  return value === "1";
}

/** Remembers that the one-time Help pointer has been shown. */
export function markHelpPointerSeen(): void {
  try {
    window.localStorage.setItem(HELP_POINTER_KEY, "1");
  } catch {
    // Storage unavailable: the pointer shows once per mount rather than once per browser.
  }
}

/**
 * Forgets everything the tour remembers, so it is a first visit again: the tour starts on its own the
 * next time the app is opened, the Help panel's tip is emphasised again the first time it is read, and
 * the one-time Help pointer may show again.
 *
 * Every key is removed by name - the tour's own prefix covers every version a tour has had, so a page
 * that was authored twice does not leave a stale "already seen" behind for either of them.
 */
export function forgetTour(): void {
  try {
    const storage = window.localStorage;
    const doomed: string[] = [];
    for (let i = 0; i < storage.length; ++i) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(KEY_PREFIX)) doomed.push(key);
    }
    for (const key of doomed) storage.removeItem(key);
  } catch {
    // Storage unavailable: there was nothing remembered to forget.
  }
}
