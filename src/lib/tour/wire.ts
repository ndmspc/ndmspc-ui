/**
 * NDMSPC UI — what the wire is doing, as a tour needs to know it.
 *
 * The app already tracks this for its own "the room is working" dialog: the operations this client has in
 * flight (`activity/`, one per websocket call a session makes) and the work the room lists on its
 * heartbeat (`room/busy`, for what someone else started). A tour step that waits for a run — and the
 * spotlight, which steps aside while one is going — needs the same two, so they are read in one place
 * rather than each knowing about both stores.
 */
import { getActivityState, subscribeActivity } from "../activity";
import { getRoomBusy, subscribeRoomBusy } from "../room";

/** Whether the wire is **quiet**: nothing in flight of ours, and none the room lists either. */
export function wireIdle(): boolean {
  return getActivityState().operations.length === 0 && getRoomBusy().length === 0;
}

/** Whether the wire is busy — a run is going, ours or someone else's. */
export function wireBusy(): boolean {
  return !wireIdle();
}

/** Subscribes to the wire going busy or quiet; returns an unsubscribe function. */
export function subscribeWire(listener: () => void): () => void {
  const stopActivity = subscribeActivity(listener);
  const stopRoom = subscribeRoomBusy(listener);
  return () => {
    stopActivity();
    stopRoom();
  };
}
