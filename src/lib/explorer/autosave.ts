/**
 * NDMSPC UI — whether a room's working state is written to this browser as it changes.
 *
 * A tiny module store, like `activity/` and `boot/`: the room's Save button, the auto-save effect and
 * the leave dialog all read the same setting, and a change reaches them all without either importing
 * the other.
 *
 * It is on by default: the state is small (a branch, some drafts, a pad arrangement), and losing work
 * because a tab was reloaded is worse than a write nobody asked for. Turned off, saving is explicit —
 * the Save button, and the leave dialog asks before dropping anything.
 */
const KEY = "ndmspc:autosave";

const listeners = new Set<() => void>();

/** Whether the setting is on. Absent (never chosen) counts as on. */
function storedValue(): boolean {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(KEY);
  } catch {
    // Storage unavailable (private mode): the default stands.
    return true;
  }
  return stored !== "0";
}

/** The setting as the store last read or wrote it, so React can subscribe to it. */
let value = storedValue();

/** The current setting, for `useSyncExternalStore`. */
export function getAutoSave(): boolean {
  return value;
}

/** Remember the choice, and tell everyone reading it. */
export function setAutoSave(enabled: boolean): void {
  try {
    window.localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    // Storage unavailable: the setting applies for this session only.
  }
  value = enabled;
  for (const listener of listeners) listener();
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeAutoSave(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
