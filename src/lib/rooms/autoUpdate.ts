/**
 * NDMSPC UI — whether a room follows the deployment's image when it is entered.
 *
 * A room keeps the image it was created with, so a deployment that moves on leaves the room behind on
 * its old revision. This is the **per-room** choice about that: a room left to itself stays on the
 * revision it runs — the lock — and following the deployment is asked for, in the Update dialog.
 *
 * The room's own record is the authority (`NdmspcRoomInfo.autoUpdate`, which the router reports), and
 * this is what the browser remembers for a room whose router does not report one yet: the same choice,
 * kept where the view can read it before the router has learned to carry it. A caller reads the pair as
 * `room.autoUpdate ?? roomAutoUpdate(room)`.
 */
const KEY_PREFIX = "ndmspc:room-auto-update.";

/** Read a stored value, or null when it is not there (or storage is unavailable). */
function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage unavailable (private mode): nothing was chosen here.
    return null;
  }
}

/**
 * Whether the room follows the deployment's image on entry.
 *
 * Absent — a room nobody has asked about — is **locked**: a room stays where it is until it is told to
 * follow, which is what every room did before this existed. Following is the deliberate act.
 */
export function roomAutoUpdate(room: string): boolean {
  if (room === "") return false;
  return read(`${KEY_PREFIX}${room}`) === "1";
}

/** Remember the choice for a room; `false` is the lock, stored explicitly so it can be told from "never asked". */
export function setRoomAutoUpdate(room: string, follow: boolean): void {
  if (room === "") return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${room}`, follow ? "1" : "0");
  } catch {
    // Storage unavailable: the choice lasts this session only.
  }
}

/** The room fields the entry rule reads: what the router reports, plus the room's own id. */
export interface NdmspcRoomUpdateFacts {
  /** The room's id, for the choice this browser remembers when the router reports none. */
  room: string;
  /** Whether the room was told to follow the deployment; absent means the router does not carry it yet. */
  autoUpdate?: boolean;
  /** Whether the room has a running pod (`replicas > 0`). `false` is what "idle" means here. */
  active?: boolean;
  /** The image tag the room runs. */
  imageTag?: string;
  /** The image the room runs, whole: the exact thing two rooms are compared by when both are known. */
  image?: string;
}

/** What the deployment is on: the image the skeleton names, and its tag as the router reports them. */
export interface NdmspcDeploymentImage {
  /** The image the deployment's skeleton names, whole - absent when the router does not report one. */
  image?: string;
  /** The deployment's tag, or "" when it reports none. */
  tag?: string;
}

/**
 * Whether entering a room should put it on the deployment's image first.
 *
 * Three things have to hold, and each exists because the others are not enough on their own:
 * - **unlocked** — the room was asked to follow, on the room itself or (until the router carries it) in
 *   this browser. A locked room is never rolled, whatever the deployment moves to;
 * - **idle** — the room has no running pod (`active === false`), so there is nobody in it to displace.
 *   An active room is never rolled out from under whoever is working in it - which is the router's own
 *   rule (`ReconcileRoom` leaves a room in use alone);
 * - **behind** — the room runs a different image from the one the deployment names. The **image** is the
 *   comparison, whole, because that is what the router itself compares (`state.image != desiredImage`):
 *   a tag can be moved onto another image (a re-pushed `latest`, a reused `local`), so tags agreeing does
 *   not mean the rooms agree. The tag is the fallback for a deployment that reports no image yet, and a
 *   deployment that names neither is not asking anything to move.
 */
export function needsUpdateOnEntry(
  facts: NdmspcRoomUpdateFacts,
  deployment: NdmspcDeploymentImage,
): boolean {
  const follows = facts.autoUpdate ?? roomAutoUpdate(facts.room);
  // Idle means the router says the room has no running pod (`active`, i.e. `replicas > 0`). Its state
  // words (`preparing|pending|ready|not ready|failed`) say nothing about that - a `ready` room with no
  // pod is exactly the one to roll - so this reads `active` and refuses to guess when it is unreported.
  if (!follows || facts.active !== false) return false;

  if (deployment.image !== undefined && deployment.image !== "") {
    return facts.image !== undefined && facts.image !== "" && facts.image !== deployment.image;
  }

  const tag = deployment.tag;
  if (tag === undefined || tag === "") return false;
  const runs = facts.imageTag;
  return runs !== undefined && runs !== "" && runs !== tag;
}
