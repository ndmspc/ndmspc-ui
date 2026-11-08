/**
 * NDMSPC UI — what the room's page notices about the room it is in.
 *
 * A room can be taken away from under a viewer: somebody else deletes it, or rolls it onto a new
 * revision. The page inside the room cannot see the router's push socket, so it asks `room/status`
 * about itself and this is the decision made from the answers — kept pure so the rules can be tested
 * without a cluster, a timer or a component.
 */
import type { NdmspcRoomStatus } from "./types";

/** Something that happened to the room a viewer was in. */
export type RoomLifecycleEvent =
  /** The room no longer exists: its Knative Service is gone. */
  | { type: "gone" }
  /** The room is serving a different revision than before — it was rolled onto another image. */
  | { type: "rolled"; revision: string }
  /**
   * The room exists but cannot be started where it is: the router's wake probe found no room for it on
   * the cluster (or a wake already left a pod the scheduler refuses). This is why a socket that never
   * opened may be capacity, not deletion.
   */
  | { type: "blocked"; code: string; error: string }
  /** The room can be started again (the blocked state ended), so a reconnect may now work. */
  | { type: "resumed" };

/**
 * The window event the room pane raises when the room it showed was deleted.
 *
 * A `CustomEvent` on `window`, with `detail: { room }`. It is how the library tells the app to leave the
 * room: the library cannot know which views a build serves, and the room list is the app's.
 */
export const ROOM_GONE_EVENT = "ndmspc:room-gone";

/** What was true at the previous successful read, so a change can be seen against it. */
export interface RoomLifecycleBaseline {
  /** Whether the room existed then. */
  exists: boolean;
  /** The revision it served then ("" until the router reports one). */
  revision: string;
  /** Whether the router said it could not be started then (see the `blocked` event). */
  blocked: boolean;
}

/** Whether a status answer says the room exists but cannot be started where it is. */
function blockedNow(status: NdmspcRoomStatus): boolean {
  // A room held up by other rooms' terminating pods is waiting for them, not terminally blocked: the
  // router says so in `wakeWaiting`, and the page keeps waiting for the room to come up.
  if (status.wakeWaiting === true) return false;
  // A pending room is a start in flight or waiting for resources: entering it opens the page, which
  // keeps waiting and connects when the room becomes active. Nothing is terminal about that.
  if (status.state === "pending") return false;
  // Only an idle room (Ready, no pod) whose wake cannot be placed is blocked right now; there is no
  // start to wait for until capacity frees.
  return status.wakeable === false;
}

/**
 * Compares one `room/status` answer with what was true before, and says what changed.
 *
 * A **missing room** is the strongest fact there is, so it wins over everything else: once the Service
 * is gone nothing about revisions matters.
 *
 * `tracked: false` with `exists: true` is deliberately **not** an event. A router that restarted has
 * forgotten rooms whose Services are still there (it re-adopts them when it reads them back), so
 * treating that as a deletion would eject people from living rooms.
 *
 * A revision is only compared once both reads have one: the first answer establishes the baseline, and
 * a room whose revision the router has not read yet says nothing.
 */
export function lifecycleOf(
  baseline: RoomLifecycleBaseline | null,
  status: NdmspcRoomStatus,
): { event: RoomLifecycleEvent | null; baseline: RoomLifecycleBaseline } {
  const next: RoomLifecycleBaseline = {
    exists: status.exists,
    revision: status.revision ?? "",
    blocked: blockedNow(status),
  };
  if (status.exists === false) return { event: { type: "gone" }, baseline: next };

  const blocked: RoomLifecycleEvent = {
    type: "blocked",
    code: status.code ?? "no_capacity",
    error: status.wakeError ?? status.error ?? "",
  };
  // The first answer establishes the baseline - except for a blocked room, which is the answer the
  // viewer is waiting for: the socket has not opened, and "it exists" is not the useful half.
  if (baseline === null) return { event: next.blocked ? blocked : null, baseline: next };
  if (next.blocked !== baseline.blocked) {
    return { event: next.blocked ? blocked : { type: "resumed" }, baseline: next };
  }
  if (baseline.revision === "" || next.revision === "") return { event: null, baseline: next };
  if (baseline.revision === next.revision) return { event: null, baseline: next };
  return { event: { type: "rolled", revision: next.revision }, baseline: next };
}

/**
 * Whether a room's page should watch the router about itself.
 *
 * Both halves matter, and the second is what keeps the **default single-room `ndmspc-server`** working:
 * it serves the app at its own root with a bare `/api`, so there is no room id to ask about (and no
 * `room/status` handler on that server either). Watching would only produce failed requests there.
 *
 * A room reached through a router always carries its id — either in `?room=` or as the `room` the host
 * passed — so that is exactly the case this turns on.
 */
export function shouldWatchRoom(hasClient: boolean, room: string): boolean {
  return hasClient && room !== "";
}

/**
 * How many consecutive "the room is gone" answers are required before acting on it.
 *
 * A deletion is permanent, so acting on a single read is tempting — but one stale or half-answered
 * read would throw a viewer out of a room that is still there. Two reads a poll apart cost nothing and
 * cannot both be wrong about a Service that exists.
 */
export const GONE_CONFIRMATIONS = 2;
