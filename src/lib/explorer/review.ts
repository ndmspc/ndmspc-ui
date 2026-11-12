/**
 * NDMSPC UI — whether a step's Save & Run **reviews** before running.
 *
 * On, the button reads **Review & Run**: it holds the step's configuration and opens the run dialog, where
 * the steps to (re)run are picked — which is also where what the room already holds is seen. Off, the step
 * runs there and then.
 *
 * A module store, like `autosave`: the Settings dialog writes it, the combination pane reads it, and a
 * change reaches every pane without either importing the other. Off by default — a step runs when it is
 * pressed — and the pane's own box still overrides it per session while the pane is up.
 *
 * The **first** step of a combination is never reviewed, whatever this says: nothing has been created yet,
 * so there is nothing to review and running it is what makes the combination.
 */
const KEY = "ndmspc:review-run";

const listeners = new Set<() => void>();

/** Whether the setting is on. Absent (never chosen) counts as off. */
function storedValue(): boolean {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(KEY);
  } catch {
    // Storage unavailable (private mode): the default stands.
    return false;
  }
  return stored === "1";
}

/** The setting as the store last read or wrote it, so React can subscribe to it. */
let value = storedValue();

/** The current setting, for `useSyncExternalStore`. */
export function getReviewRun(): boolean {
  return value;
}

/** Remember the choice, and tell everyone reading it. */
export function setReviewRun(enabled: boolean): void {
  try {
    window.localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    // Storage unavailable: the setting applies for this session only.
  }
  value = enabled;
  for (const listener of listeners) listener();
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeReviewRun(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
