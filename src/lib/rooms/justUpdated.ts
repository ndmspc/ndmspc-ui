/**
 * NDMSPC UI — the version a room was just rolled onto before it was entered.
 *
 * The entry path (see `NdmspcRooms`) rolls an idle room that is behind the deployment *before* it opens
 * it, and what the viewer then sees is the room starting — in a pane that belongs to another view
 * entirely, which has no way of knowing what just happened to the room. This is that one fact, written
 * on the way in and read while the room wakes.
 *
 * It is deliberately short-lived: a room that was rolled and has since been up for a while is not news,
 * and saying "just updated" about it would be wrong. The window is wide enough to cover a room coming up
 * from zero on a slow cluster and nothing more.
 */
const WINDOW_MS = 10 * 60 * 1000;

/** The version last noted, and when — "" when nothing was noted. */
let tag = "";
let at = 0;

/** Note that a room is being rolled onto `tag` (`""` forgets it). */
export function noteRoomUpdated(next: string): void {
  tag = next;
  at = next === "" ? 0 : Date.now();
}

/** The version the room was just rolled onto, or "" when that was long enough ago to not be news. */
export function roomJustUpdatedTo(now: number = Date.now()): string {
  if (tag === "" || now - at > WINDOW_MS) return "";
  return tag;
}
