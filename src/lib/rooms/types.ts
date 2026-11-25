/**
 * NDMSPC UI — room router types.
 *
 * These mirror the ndmspc room router's contract (`Ndmspc::NRoomClient`): every
 * action answers an MCP `tools/call` with a `{"result", "payload" | "error"}`
 * envelope, and these are the payloads the UI consumes. Rooms are Knative
 * Services created on demand; `ndmspc-room-tui` drives the same endpoint, so the
 * two clients always see the same registry.
 */

/** State a room can be in, as reported by the router. */
export type NdmspcRoomState = "preparing" | "pending" | "ready" | "not ready" | "failed";

/**
 * Step a room's background creation has reached while `state` is `"preparing"`.
 * `failed` is also reported in `phase` when a creation fails, and `pending` when the room is
 * waiting for the cluster to have room for its pod.
 */
export type NdmspcRoomPhase = "service" | "ready" | "route" | "restore" | "pending" | "failed";

/** Machine-readable code the router reports beside an error message. */
export type NdmspcRoomCode =
  | "no_capacity"
  | "name_conflict"
  | "not_owner"
  | "unknown_profile"
  | "unknown_image"
  | "container_error"
  | "in_use";

/**
 * The tokens that open a room, as reported by the router.
 *
 * One may do anything in the room (`rw`), the other may only read it (`ro`) — a read-only token is
 * refused anything but a GET. Both are minted when the room is created, so a room can hand out a
 * read-write link and a read-only one to different people. A room the router gave no tokens to (one
 * created before access existed) enforces nothing and reports no `access` at all.
 */
export interface NdmspcRoomAccess {
  /** Token that opens the room and may do anything in it. */
  rw: string;
  /** Token that opens the room but may only read it. */
  ro: string;
}

/**
 * Which of a room's two links a session was opened with: one may do anything in the room (`rw`), the
 * other may only read it (`ro`).
 */
export type NdmspcRoomAccessLevel = "rw" | "ro";

/**
 * The container resources a room's Service declares, as Kubernetes spells them (`500m`, `2`, `512Mi`).
 *
 * What the room is *allowed*, not what it is using: the values come from the room skeleton the router
 * stamped onto the Service, so they are known even when the room is scaled to zero — and they are what
 * a room profile would set.
 */
export interface NdmspcRoomResources {
  /** What the room is guaranteed; the scheduler places a pod against these. */
  requests?: {
    cpu?: string;
    memory?: string;
  };
  /** The ceiling the room may reach. */
  limits?: {
    cpu?: string;
    memory?: string;
  };
}

/**
 * One pod profile a deployment offers, as the room skeleton declares it.
 *
 * Profiles are named sets of container resources (`small`, `medium`, `large` in the shipped
 * skeleton, but the names are the deployment's): a room is created at one, and keeps it.
 */
export interface NdmspcRoomProfile {
  /** What a room created at this profile may use; absent when the profile declares none. */
  resources?: NdmspcRoomResources;
}

/**
 * Why a room's container last died, as the router read it off the pod.
 *
 * A room that runs out of memory is killed by the kernel, so it never says anything itself: this is
 * the only account of it. The router keeps it on the room's Service, because the pod that carried it
 * goes away when the room scales to zero.
 */
export interface NdmspcRoomLastError {
  /** The container's own reason, e.g. `OOMKilled`, `Error`, `Evicted`. */
  reason: string;
  /** The code it exited with (137 is a kill, usually out of memory). */
  exitCode: number;
  /** Epoch seconds it terminated (0 when the cluster did not say). */
  at: number;
  /** How many times the container had been restarted by then. */
  restarts: number;
  /** The router's sentence: what happened, in the room's own terms. */
  message: string;
}

/** What a room list knows about a room a caller is entering. */
export interface NdmspcRoomEntry {
  /** Client-chosen room id (the `?room=` value), e.g. `test`. */
  id: string;
  /** Kubernetes resource name, e.g. `ndmspc-room-test`. */
  name: string;
  /**
   * The level of the link being entered — `rw` or `ro` — or `null` for a room the router gave no
   * tokens to, which enforces nothing and has no levels to choose between.
   */
  level: NdmspcRoomAccessLevel | null;
  /**
   * Both tokens that open the room, when it enforces access. Handed over so the session can switch
   * between the levels; a caller that only wants to open the link it chose can ignore it.
   */
  access?: NdmspcRoomAccess;
  /**
   * The image the room runs, whole (e.g. `registry/ndmspc/base:v1.4.0-rc35`), as the router reports it.
   *
   * Handed over so the room can name the version it is on — the room's own bootstrap knows its build and
   * not the image it was rolled onto, and the router (which does) is not otherwise read from inside a
   * room. Absent for a caller that did not say.
   */
  image?: string;
}

/** One room as returned by `room_list` (and embedded in `room_open`). */
export interface NdmspcRoomInfo {
  /** Kubernetes resource name, e.g. `ndmspc-room-test`. */
  name: string;
  /** Client-chosen room id, e.g. `test`. */
  room: string;
  /** Latest ready Knative revision, when known. */
  revision: string;
  /**
   * Epoch seconds the router last had evidence of the room being wanted: it was asked about
   * (`room/status`, or the open that made it) or its pod was found running.
   */
  lastSeen: number;
  /** Knative Service `Ready` condition. */
  ready: boolean;
  /** Running pods of the latest revision (`0` when idle). */
  replicas: number;
  /** `replicas > 0`. */
  active: boolean;
  /**
   * Epoch seconds the room's running pod started, i.e. since when it has been in use; `0` when the
   * room is idle, or when the router could not read it from the pod.
   */
  activeSince: number;
  /** `preparing | pending | ready | not ready | failed` (empty when the router omits it). */
  state: NdmspcRoomState | "";
  /** Whether the router is still creating the room. */
  preparing: boolean;
  /** Creation step, while `preparing`; `pending` while the room waits for cluster resources. */
  phase: NdmspcRoomPhase | "";
  /** Why it is not serving; empty otherwise. For a pending room it is the scheduler's message. */
  error: string;
  /** Failure code, e.g. `no_capacity` (a pending room reports it too). */
  code: string;
  /**
   * Whether an **idle** room could be started right now, as the router probed it (a room that is Ready
   * with no pod, which is the normal resting state). Absent when it was not probed.
   */
  wakeable?: boolean;
  /**
   * Whether an idle room is held up by **other rooms' terminating pods**: their reservations are still
   * held, so the cluster cannot place this room yet - it is waiting for them, not idle.
   */
  wakeWaiting?: boolean;
  /** Why an idle room cannot start now: the scheduler's message, or what the cluster is short of. */
  wakeError?: string;
  /** Epoch seconds the wake probe last ran. */
  wakeCheckedAt?: number;
  /** Epoch seconds a pending room started waiting for cluster resources (0/absent when it is not). */
  pendingSince?: number;
  /** Epoch seconds the creation began. */
  startedAt: number;
  /**
   * Seconds the router took from the creation start to the room being ready, as the router measured
   * it. Absent while it is still starting, for a room that failed or is pending, and for one the
   * router adopted without its start (a router restart forgets it).
   */
  startedIn?: number;
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
  /** What the room's Service declares it may use; absent for one that declares nothing. */
  resources?: NdmspcRoomResources;
  /** The pod profile the room was created at; absent for a deployment that offers none. */
  profile?: string;
  /**
   * The image the room runs, tag included (e.g. `registry.gitlab.com/ndmspc/ndmspc/base:v1.4.0-rc12`).
   * Absent for a room the router has not reported one for (e.g. still being created).
   */
  image?: string;
  /** That image's tag on its own (e.g. `v1.4.0-rc12`), which the table's image column shows. */
  imageTag?: string;
  /**
   * Whether this room follows the deployment's image when it is entered, as the router keeps it on the
   * room itself (`ndmspc.io/room-auto-update`). `false` is the lock; absent means the router does not
   * carry the field, and the view falls back to what this browser remembers.
   */
  autoUpdate?: boolean;
  /** Why its container last died; absent for a room that has never died. */
  lastError?: NdmspcRoomLastError;
  /**
   * Who created the room, when the router knows: an email address or a user name. Absent for a room
   * created before ownership existed, or by a caller that identified itself to nobody.
   */
  owner?: string;
}

/** An amount of CPU and memory in the base units a sum is exact in. */
export interface NdmspcResourceAmounts {
  /** CPU in milli-cores: 250 is a quarter of a core. */
  cpuMillis: number;
  /** Memory in bytes. */
  memBytes: number;
}

/** The two sides of what something on the cluster has been promised: reserved, and the ceiling. */
export interface NdmspcResourceSide {
  requests?: NdmspcResourceAmounts;
  limits?: NdmspcResourceAmounts;
}

/** One node's share of the cluster, as `room/capacity` reports it. */
export interface NdmspcNodeCapacity {
  name: string;
  allocatable: NdmspcResourceAmounts;
  requests: NdmspcResourceAmounts;
  free: NdmspcResourceAmounts;
}

/** How many more rooms of one profile could start, and what runs out first. */
export interface NdmspcProfileFit {
  count: number;
  limitedBy: "cpu" | "memory";
}

/**
 * Those counts per side of the declaration: how many more rooms fit by what they reserve, and how
 * many by the ceilings they may reach. A router that reports only one map has both sides read from it.
 */
export interface NdmspcProfileFits {
  requests?: Record<string, NdmspcProfileFit>;
  limits?: Record<string, NdmspcProfileFit>;
}

/**
 * Payload of `room/capacity`: what the cluster has, what the rooms cost, and what is left.
 *
 * These are **reservations**, not live usage - the requests the scheduler weighs, which is what
 * decides whether another room can start. Every member is optional because the router reports what it
 * was allowed to read: `complete` says whether that was everything.
 */
export interface NdmspcRoomCapacity {
  /** How many nodes were counted; absent when the router could not read them. */
  nodes?: number;
  /** What those nodes can give in total. */
  allocatable?: NdmspcResourceAmounts;
  /** What everything on the cluster already reserves - what the scheduler places against. */
  requests?: NdmspcResourceAmounts;
  /** The most it may reach: the same pods' limits, which is what they can burst into. */
  limits?: NdmspcResourceAmounts;
  /** What the rooms reserve and may reach, and how many of them there are. */
  rooms?: NdmspcResourceSide & { count: number };
  /** What is not a room: the platform, and the router itself. */
  other?: NdmspcResourceSide;
  /** `allocatable - requests`, floored at zero; absent when either side is unknown. */
  free?: NdmspcResourceAmounts;
  /** Per node, because free across the cluster is not free on a node. */
  perNode?: NdmspcNodeCapacity[];
  /** How many more rooms of each profile could start on the biggest free node, per side. */
  fits?: NdmspcProfileFits;
  /** Whether these numbers cover the whole cluster. */
  complete: boolean;
}

/** Payload of `room_list`. */
export interface NdmspcRoomList {
  rooms: NdmspcRoomInfo[];
  /** Idle TTL in seconds, after which a room is deleted. */
  ttl: number;
  /**
   * How long a room may wait for cluster resources before the router reports it failed (0 = for ever).
   * Absent for a router that does not bound the wait.
   */
  pendingTtl?: number;
  /**
   * The router process that answered, when it names itself.
   *
   * A push socket can outlive the rollout that replaced its router: the old pod keeps serving its
   * connections, and its registry can disagree with the one the polls reach (a room it still calls
   * pending may already be active in the new router). A view compares this with the last full list
   * and ignores a push from a different router rather than letting the row blink between the two.
   * Absent from a router that does not name itself.
   */
  instance?: string;
  /**
   * The pod profiles this deployment offers, by name, with what each one grants. Absent for a
   * deployment that offers none, in which case there is nothing to choose.
   */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** The profile a room gets when `room/open` names none; absent when there are no profiles. */
  defaultProfile?: string;
  /**
   * Whether the router answered this caller as an admin (its `NDMSPC_ROOM_ADMINS`), which is why the
   * list may hold rooms that are not theirs.
   *
   * The router is the one that decides; a view says so rather than keeping a second copy of the list.
   */
  admin?: boolean;
  /**
   * Whether the router answered this caller as a guest (an authenticated user not on the deployment's
   * allowed list): it may look at the rooms but not change them. Absent when the router has not said.
   */
  guest?: boolean;
  /**
   * The image tags a room may be rolled onto (`room_upgrade`, the room view's Update dialog), as the
   * deployment offers them. The deployment's own current tag is always among them; older tags are the
   * revert targets. Absent when the deployment offers none.
   */
  imageTags?: string[];
  /** The deployment's current tag (the skeleton image's own). Rooms on another tag are due an update. */
  currentTag?: string;
  /**
   * The image the deployment names, whole (`NdmspcRoomImage(skeleton)`), when the router reports it.
   *
   * The exact thing a room's own {@link NdmspcRoomInfo.image} is compared against: a tag alone cannot
   * tell a re-pushed image from the one already running, which is why the router's own convergence test
   * compares images (`state.image != desiredImage`) and this follows suit.
   */
  currentImage?: string;
}

/**
 * One image a room has actually run: a Knative Revision of its Service.
 *
 * A room's Service keeps a Revision per roll, and each carries the image it ran, so this is the room's
 * own version history - what `room_status` reports as `versions` (newest first) and what the update
 * dialog offers to roll back to. Revisions age out under Knative's garbage collector.
 */
export interface NdmspcRoomVersion {
  /** The Knative Revision name, e.g. `ndmspc-room-test-00002`. */
  revision: string;
  /** The image that revision ran (absent when the Revision did not report one). */
  image?: string;
  /** That image's tag on its own. */
  imageTag?: string;
  /** Epoch seconds the revision was created (0 when unknown). */
  created?: number;
  /** Whether the revision is active (its pods may still serve). */
  active?: boolean;
  /** Whether this is the revision the room serves now. */
  current?: boolean;
}

/** Payload of `room_status`. Unknown keys are kept for advanced display. */
export interface NdmspcRoomStatus {
  room: string;
  name: string;
  /** Query parameter carrying the room id (`room`). */
  param: string;
  /** Whether the router is tracking the room. */
  tracked: boolean;
  /** Whether the Knative Service exists in the cluster. */
  exists: boolean;
  revision?: string;
  lastSeen?: number;
  ready?: boolean;
  state?: NdmspcRoomState | "";
  preparing?: boolean;
  phase?: NdmspcRoomPhase | "";
  startedAt?: number;
  /** Whether a session snapshot is stored for the room. */
  hasSnapshot?: boolean;
  /** How the room's session was obtained: `restored` or `live`. */
  session?: string;
  error?: string;
  code?: string;
  /** Whether an idle room could be started right now, and why not (see {@link NdmspcRoomInfo.wakeable}). */
  wakeable?: boolean;
  /** Whether the room is held up by other rooms' terminating pods (see {@link NdmspcRoomInfo.wakeWaiting}). */
  wakeWaiting?: boolean;
  wakeError?: string;
  wakeCheckedAt?: number;
  /** Epoch seconds a pending room started waiting for cluster resources (see {@link NdmspcRoomInfo.pendingSince}). */
  pendingSince?: number;
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
  /** What the room's Service declares it may use (see {@link NdmspcRoomResources}). */
  resources?: NdmspcRoomResources;
  /** The pod profile the room was created at (see {@link NdmspcRoomProfile}). */
  profile?: string;
  /** The image the room runs, tag included (see {@link NdmspcRoomInfo.image}). */
  image?: string;
  /** That image's tag on its own (see {@link NdmspcRoomInfo.imageTag}). */
  imageTag?: string;
  /** Why its container last died (see {@link NdmspcRoomLastError}). */
  lastError?: NdmspcRoomLastError;
  /**
   * The images this room has actually run (its Knative revisions), newest first - the rollback list
   * (see {@link NdmspcRoomVersion}). Absent for a room the router could not read revisions for.
   */
  versions?: NdmspcRoomVersion[];
  /** Who the room belongs to, when the router knows (see {@link NdmspcRoomInfo.owner}). */
  owner?: string;
  [key: string]: unknown;
}

/** Payload of `room_open`. Unknown keys (e.g. `ttl`) are kept. */
export interface NdmspcRoomOpen {
  room: string;
  name: string;
  revision?: string;
  param?: string;
  /** URL a client opens the room with, e.g. `?room=test`. */
  url?: string;
  ttl?: number;
  state?: NdmspcRoomState | "";
  phase?: NdmspcRoomPhase | "";
  startedAt?: number;
  session?: string;
  error?: string;
  code?: string;
  /** Whether an idle room could be started right now, and why not (see {@link NdmspcRoomInfo.wakeable}). */
  wakeable?: boolean;
  /** Whether the room is held up by other rooms' terminating pods (see {@link NdmspcRoomInfo.wakeWaiting}). */
  wakeWaiting?: boolean;
  wakeError?: string;
  wakeCheckedAt?: number;
  /** Epoch seconds a pending room started waiting for cluster resources (see {@link NdmspcRoomInfo.pendingSince}). */
  pendingSince?: number;
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
  /** Who the room belongs to, when the router knows (see {@link NdmspcRoomInfo.owner}). */
  owner?: string;
  /**
   * Why its container last died, when the router knows: a room opened again says what its
   * predecessor died of, which is how a repeat offender explains itself.
   */
  lastError?: NdmspcRoomLastError;
  /**
   * Whether this call created the room, or found it already there.
   *
   * `room/open` is ensure, so an existing room is not a failure - the id it answers with is the room
   * either way - but a client that just asked for one may want to say which of the two happened.
   */
  created?: boolean;
  [key: string]: unknown;
}

/** Payload of `room_close`. */
export interface NdmspcRoomClose {
  room: string;
  name: string;
}

/**
 * Payload of `room_upgrade`.
 *
 * The same shape as `room_open`, because an upgrade goes through the same ensure path: it rolls the
 * room onto the chosen tag in the background (`state: "preparing"`), or answers the ready room.
 */
export interface NdmspcRoomUpgrade {
  room: string;
  name: string;
  revision?: string;
  param?: string;
  url?: string;
  ttl?: number;
  state?: NdmspcRoomState | "";
  phase?: NdmspcRoomPhase | "";
  startedAt?: number;
  /** The image the room is being rolled onto (tag included), and its tag on its own. */
  image?: string;
  imageTag?: string;
  error?: string;
  code?: string;
  access?: NdmspcRoomAccess;
  owner?: string;
  [key: string]: unknown;
}

/** One room entry in a `room_backup` document. */
export interface NdmspcRoomBackupEntry {
  room: string;
  name: string;
  revision: string;
  lastSeen: number;
  /** Session snapshot (opened file, commands, drill-down point), when captured. */
  snapshot?: Record<string, unknown>;
  /** Who the room belongs to, so a restore hands it back to the same person. */
  owner?: string;
  /** The size it was created at; a `room_import` recreates the room at it. */
  profile?: string;
  /** The image it is pinned to; applied only when the deployment offers it. */
  image?: string;
}

/** The document produced by `room_backup` and replayed by `room_restore`. */
export interface NdmspcRoomBackup {
  version: number;
  createdAt: number;
  router: {
    namespace: string;
    prefix: string;
    param: string;
    ttl: number;
  };
  rooms: NdmspcRoomBackupEntry[];
  [key: string]: unknown;
}

/** One entry in a `room_restore` result. */
export interface NdmspcRoomRestoreEntry {
  room: string;
  name: string;
  revision: string;
  /** `restored`, or `live` when the room was already in use and left alone. */
  session?: string;
  error?: string;
  code?: string;
}

/** Payload of `room_restore`. */
export interface NdmspcRoomRestoreResult {
  restored: NdmspcRoomRestoreEntry[];
  failed: NdmspcRoomRestoreEntry[];
}

/** A setting an import could not apply, and why - an image this deployment does not offer. */
export interface NdmspcRoomImportSkip {
  setting: string;
  reason: string;
}

/** One step of a room's configuration: a tool the room ran, and what it was run with. */
export interface NdmspcRoomConfigStep {
  action: string;
  params?: Record<string, unknown>;
}

/**
 * One room's configuration, as `room_config` answers it and `room_import` takes it.
 *
 * It is what somebody hands to somebody else: the file, the steps that were run, the size the room was
 * created at and what was on screen — and nothing about the room itself. There is no id, no owner and
 * no link in it, so importing one makes a room of the importer's own.
 */
export interface NdmspcRoomConfig {
  /** Format version. */
  v: number;
  /** The file the room had open. */
  file?: string;
  /** The size the room was created at; absent when the deployment defines no sizes. */
  profile?: string;
  /** The steps that were run, in the tools' own vocabulary. */
  steps?: NdmspcRoomConfigStep[];
  /** What was on screen: the sessions, the pads and their tabs, and the drill-down point. */
  view?: {
    sessions?: Record<string, string>;
    pads?: Record<string, unknown>;
    point?: unknown[];
  };
}

/** Payload of `room_import`: the room the config became. */
export interface NdmspcRoomImportResult {
  room: string;
  name: string;
  revision: string;
  /** `restored` when the config's session was replayed, `live` when the room was already in use. */
  session?: string;
  /** The size the room was created at. */
  profile?: string;
  /** The image it was pinned to, when the deployment offers it. */
  image?: string;
  /** Settings that were dropped rather than applied, said out loud instead of failing the import. */
  skipped?: NdmspcRoomImportSkip[];
}

/** Options for {@link NdmspcRoomClient}. */
export interface NdmspcRoomClientOptions {
  /**
   * Room router base URL (e.g. `http://localhost:8080`). A full `.../api/mcp`
   * endpoint is accepted too and used as-is.
   */
  baseUrl: string;
  /** Supplies the `Authorization` header (from the auth service). */
  getAuthHeaders?: () => Record<string, string>;
  /**
   * Supplies the OIDC access token, read when the rooms websocket authenticates.
   *
   * A socket cannot send a header: it presents its token in the first frame the server expects
   * (`{"event":"authenticate","token":"…"}`), so the view needs the token itself and not only the
   * header it is wrapped in. Absent on a deployment with no login, which needs none.
   */
  getToken?: () => string | null;
  /**
   * Supplies the owner to assert on every room request, read at call time.
   *
   * The router believes a verified identity and only falls back to this, so it is what makes a room
   * belong to someone where there is no login. An empty string says nothing about the caller, which
   * is what an operator's view wants: every room.
   */
  getOwner?: () => string;
  /**
   * Supplies the email to assert beside the owner, read at call time.
   *
   * A token carries both a user name and an email, and a client that sends both is recognised by an
   * admin list written in either form - while the owner it sends is what names the rooms it creates.
   */
  getOwnerEmail?: () => string;
  /** `fetch` implementation; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Request timeout in milliseconds. Defaults to five minutes — opening a room can take minutes. */
  timeoutMs?: number;
  /** `fetch` credentials mode. Defaults to `"same-origin"`. */
  credentials?: RequestCredentials;
}

/**
 * Who is looking at the room view, which decides what they are shown.
 *
 * The router is what enforces this - an admin list there (`NDMSPC_ROOM_ADMINS`) and the identity it
 * verified or was told - so these values only have to agree with it. Where there is no login to get
 * an identity from, this is where it comes from.
 */
export interface NdmspcRoomViewer {
  /** The identity room requests carry (an email address or a user name); "" says nothing. */
  owner: string;
  /** The email to send beside the owner, when the owner is not it; "" for none. */
  email?: string;
  /** Whether that identity may see every room, not only its own. */
  admin: boolean;
}

/** Options for {@link NdmspcRoomService}. */
export interface NdmspcRoomServiceOptions extends NdmspcRoomClientOptions {
  /** Seconds between automatic room-list refreshes (`0` = manual only). Defaults to `2`. */
  refreshSeconds?: number;
  /** Called when a request is rejected for authentication, to refresh the token. */
  onAuthError?: () => void;
  /** Who is looking, so requests carry their identity and the list holds their rooms. */
  viewer?: NdmspcRoomViewer;
}

/** Immutable snapshot returned by {@link NdmspcRoomService.getState}. */
export interface NdmspcRoomStateSnapshot {
  /** Rooms the router is tracking (empty until the first successful refresh). */
  rooms: NdmspcRoomInfo[];
  /** Idle TTL in seconds. */
  ttl: number;
  /** The pod profiles a room can be created as; absent/empty when the deployment offers none. */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** The profile a room gets when none is chosen. */
  defaultProfile?: string;
  /** The image tags a room may be rolled onto (see {@link NdmspcRoomList.imageTags}). */
  imageTags?: string[];
  /** The deployment's current image tag (see {@link NdmspcRoomList.currentTag}). */
  currentTag?: string;
  /** The image the deployment names, whole (see {@link NdmspcRoomList.currentImage}). */
  currentImage?: string;
  /**
   * The session a room would be restored from - what a backup stores for it - once one has been read.
   * `null` means the room has stored none, `undefined` that none has been read yet.
   */
  session?: unknown | null;
  /** Which room {@link session} belongs to, so a view never shows one room's state for another. */
  sessionRoom?: string;
  /**
   * What the cluster has for rooms and what they cost, once a panel has asked for it. Absent until
   * then: the router reads the whole cluster to answer, so it is asked for, not polled with the list.
   */
  capacity?: NdmspcRoomCapacity;
  /** Why the last capacity read failed; empty when it did not. */
  capacityError: string;
  /**
   * Whether the router answered this view as an admin, when it has said so.
   *
   * The router is the one that holds the admin list, so its answer wins over what the view was
   * configured with - and `undefined` means it has not answered yet.
   */
  admin?: boolean;
  /**
   * Whether the router answered this view as a guest (read-only), when it has said so. `undefined`
   * means it has not answered yet.
   */
  guest?: boolean;
  /** Whether the last refresh reached the router. */
  connected: boolean;
  /** Whether a mutating action (open/close/status/backup/restore) is in flight. */
  busy: boolean;
  /** What the in-flight action is doing, e.g. `creating test`. */
  busyLabel: string;
  /** Whether the router is pushing the list to this view over its websocket. */
  watching: boolean;
  /**
   * The room somebody just went into, and when. Entering a room opens it, so it is in use from that
   * moment, while a row only learns about pods from the router - which takes seconds to report one.
   * A view reads this to hold that room as active until the router agrees (see `usedRooms`).
   */
  justUsed: { room: string; at: number } | null;
  /** Last successful action or information message. */
  message: string;
  /** Last failure; cleared by the next success. */
  error: string;
  /** The room the cached {@link detail} belongs to. */
  detailRoom: string;
  /** Payload of the last `room_status` call. */
  detail: NdmspcRoomStatus | null;
  /** Local wall-clock time (HH:MM:SS) of the last refresh. */
  lastUpdated: string;
}

/** The windows the usage statistics answer for. `all` is everything still on disk. */
export type NdmspcStatsRange = "24h" | "7d" | "30d" | "all";

/**
 * Who a statistics answer is about: `all` is everyone the router recorded, `me` is the caller's own
 * sessions and the rooms they own. The router decides what "me" is from the verified identity, so a
 * client can never ask for somebody else.
 */
export type NdmspcStatsScope = "all" | "me";

/** The window a statistics answer covers. */
export interface NdmspcStatsWindow {
  name: string;
  from: number;
  to: number;
  /** Seconds per series bucket (3600 for a day, 86400 otherwise). */
  bucket: number;
}

/** One bucket of the users/sessions/rooms series. */
export interface NdmspcStatsPoint {
  ts: number;
  users: number;
  sessions: number;
  /** Rooms opened in this bucket. */
  rooms: number;
  /** Rooms with at least one connected user at the end of the bucket. */
  activeRooms: number;
  /** Open rooms with nobody connected at the end of the bucket. */
  idleRooms: number;
}

/** Aggregate usage for a window (`ndmspc/stats/summary`). */
export interface NdmspcStatsSummary {
  /** False when the deployment does not record usage (no writable stats directory). */
  enabled: boolean;
  range?: NdmspcStatsWindow;
  users: {
    /** Distinct users seen in the requested window. */
    distinct: number;
    /** Distinct users in the last day, week and month, whatever window was requested. */
    last24h: number;
    last7d: number;
    last30d: number;
    /** Distinct users seen in a room (rather than only in the rooms view). */
    inRooms: number;
    /** Room sessions that ended or were still open in the window. */
    sessions: number;
    totalSessionSeconds: number;
    avgSessionSeconds: number;
  };
  rooms: {
    opened: number;
    closed: number;
    expired: number;
    failed: number;
    upgraded: number;
    /** Rooms still open at the end of the window. */
    active: number;
    /** Rooms the router is tracking right now. */
    tracked: number;
    intervals: number;
    totalLifetimeSeconds: number;
    totalIdleSeconds: number;
    avgLifetimeSeconds: number;
    avgIdleSeconds: number;
    byProfile: Record<string, number>;
    byImageTag: Record<string, number>;
  };
  ui: {
    /** Distinct users that used the rooms UI. */
    distinct: number;
    sessions: number;
    totalSessionSeconds: number;
    totalIdleSeconds: number;
    avgSessionSeconds: number;
    avgIdleSeconds: number;
  };
  versions: {
    client: Record<string, number>;
    server: Record<string, number>;
    imageTag: Record<string, number>;
  };
  /** Actions actually run, by count (e.g. `ndmspc/ngnt/open`). */
  tools: Record<string, number>;
  series: NdmspcStatsPoint[];
  server?: { name?: string; version?: string; public?: boolean };
  /** Which caller the answer was narrowed to, as the router reported it. */
  scope?: NdmspcStatsScope;
  /** The person an admin narrowed the answer to, as the router reported it. */
  user?: string;
}

/** One user's usage in a window (`ndmspc/stats/users`, admins only). */
export interface NdmspcStatsUser {
  user: string;
  firstSeen: number;
  lastSeen: number;
  roomSessions: number;
  roomSeconds: number;
  uiSessions: number;
  uiSeconds: number;
  uiIdleSeconds: number;
  clientVersion: string;
  rooms: string[];
  clients: string[];
}
