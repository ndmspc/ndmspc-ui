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
 * the one-time Help pointer may show again. The marks of the tours that were walked to their end go with
 * it — they are the same kind of memory, and a user asking to forget the tour means these too.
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
  notifyFinished();
}

/** The prefix one tour's own "walked to its end" is remembered under — by tour, not by version. */
const FINISHED_PREFIX = `${KEY_PREFIX}finished:`;

/** The finished tours as last handed out: the same set goes back while it says the same thing. */
let finishedCache: ReadonlySet<string> = new Set<string>();

/** Who to tell when the finished marks change, so whatever shows them is drawn again. */
const finishedListeners = new Set<() => void>();

/**
 * The tours this browser has walked to their **end** — skipping one does not count. One key each, named
 * by the tour itself (`<tool>#<index>` for a tool's tour, `workflow` for the room's), so a tour finished
 * in one room reads as finished in another.
 *
 * Read fresh, and the same set handed back while it says the same thing: a `useSyncExternalStore` reader
 * compares what it is given, so an unchanging answer has to be the same object, while a change made
 * anywhere — this tab, or another one — still shows up.
 */
export function finishedTours(): ReadonlySet<string> {
  const found = readFinished();
  if (sameIds(finishedCache, found)) return finishedCache;
  finishedCache = found;
  return found;
}

/** Every finished mark in storage, read now. */
function readFinished(): ReadonlySet<string> {
  const found = new Set<string>();
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; ++i) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(FINISHED_PREFIX)) {
        found.add(key.slice(FINISHED_PREFIX.length));
      }
    }
  } catch {
    // Storage unavailable: nothing is remembered, so nothing reads as finished.
  }
  return found;
}

/** Whether two sets of ids say the same thing. */
function sameIds(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
  if (one.size !== other.size) return false;
  for (const id of other) {
    if (!one.has(id)) return false;
  }
  return true;
}

/** Remembers that a tour was walked to its end. */
export function markTourFinished(id: string): void {
  try {
    window.localStorage.setItem(`${FINISHED_PREFIX}${id}`, "1");
  } catch {
    // Storage unavailable: the tour reads as unfinished the next time around.
  }
  notifyFinished();
}

/** Subscribes to the finished marks changing (a tour finished, or them all forgotten). */
export function subscribeFinishedTour(listener: () => void): () => void {
  finishedListeners.add(listener);
  return () => {
    finishedListeners.delete(listener);
  };
}

/** Tells whoever shows the finished marks to read them again. */
function notifyFinished(): void {
  for (const listener of finishedListeners) listener();
}
