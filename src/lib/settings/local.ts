/**
 * NDMSPC UI — what this app keeps in `localStorage`.
 *
 * The app stores a handful of small choices in the browser: the theme, whether the tour and the Help
 * tip have been seen, the analytics answer, a room's pads and the remembered split. They are written
 * by the module that owns each one, so there is no single store to ask — and that is why "clear" is
 * defined by **exclusion** rather than by a list that would go stale the moment a new key is added:
 * everything this origin holds is ours to clear, except the sign-in library's own keys (clearing
 * settings must not sign anybody out).
 *
 * Reads and writes go through the `length`/`key(i)` API rather than `Object.keys`: a real
 * `localStorage` is not a plain object, so its own properties are not the keys it holds.
 */

/** What is never ours to remove: the auth library's session, and its callback bookkeeping. */
const FOREIGN = [/^kc[-.]/i, /^keycloak/i, /^oidc[-.]/i];

/** Whether a stored key belongs to the app rather than to the sign-in library. */
function isOurs(key: string): boolean {
  return !FOREIGN.some((pattern) => pattern.test(key));
}

/** Every key this app may clear, in the order the browser reports them. */
export function listAppStorageKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < globalThis.localStorage.length; ++i) {
      const key = globalThis.localStorage.key(i);
      if (key !== null && isOurs(key)) keys.push(key);
    }
  } catch {
    // Storage unavailable (a private window, a blocked origin): there is nothing to list.
  }
  return keys;
}

/**
 * Removes every key the app may clear, and reports how many went.
 *
 * A key that cannot be removed (storage disabled, or emptied between the listing and the removal) is
 * left alone rather than thrown over: this is a convenience, not something to fail a dialog with.
 */
export function clearAppStorage(): number {
  let removed = 0;
  for (const key of listAppStorageKeys()) {
    try {
      globalThis.localStorage.removeItem(key);
      ++removed;
    } catch {
      // Storage unavailable: nothing more to do.
    }
  }
  return removed;
}
