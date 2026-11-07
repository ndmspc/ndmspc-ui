/**
 * NDMSPC UI — the room a tab is in, remembered for a reload.
 *
 * Kept apart from `NdmspcApp.tsx` so that file exports only its component, and so anything that needs to
 * forget the room (the app, when the room was deleted elsewhere) shares one definition of the key
 * rather than repeating the string.
 */

/**
 * The room this tab is in, remembered in `sessionStorage` so a reload returns to it — the version notice
 * reloads the page, and a room left open should not become the room list. Per tab, because it is that
 * tab's room.
 */
export const ENTERED_KEY = "ndmspc:entered-room";

/** Forget the room this tab was in, so the next load shows the app rather than re-entering it. */
export function forgetEnteredRoom(): void {
  try {
    globalThis.sessionStorage?.removeItem(ENTERED_KEY);
  } catch {
    // Storage unavailable: there is nothing remembered to forget.
  }
}
