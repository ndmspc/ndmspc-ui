/**
 * NDMSPC UI — where a wait is shown.
 *
 * The app-wide overlay is a modal: it covers the whole window, which is right for a wait nobody asked
 * for. A view that is **already** showing what is running - the run dialog, watching the steps it
 * started - registers itself here as a host, and the overlay stays out of the way, so the same wait is
 * read inside that view rather than on top of it.
 *
 * A count, not a flag: two dialogs can be open at once (a nested one), and the overlay must wait for the
 * last of them to go.
 */
let hosts = 0;
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

/** Whether a view is showing the waits itself. */
export function activityHosted(): boolean {
  return hosts > 0;
}

/** Subscribes to host changes; returns an unsubscribe function. */
export function subscribeActivityHost(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Registers this view as a host of the waits.
 * @return The unregister: call it when the view goes away (an effect's cleanup).
 */
export function hostActivity(): () => void {
  hosts += 1;
  announce();
  return () => {
    hosts = Math.max(0, hosts - 1);
    announce();
  };
}
