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
export type NdmspcRoomState = "preparing" | "ready" | "not ready" | "failed";

/**
 * Step a room's background creation has reached while `state` is `"preparing"`.
 * `failed` is also reported in `phase` when a creation fails.
 */
export type NdmspcRoomPhase = "service" | "ready" | "route" | "restore" | "failed";

/** Machine-readable code the router reports beside an error message. */
export type NdmspcRoomCode = "no_capacity" | "name_conflict";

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

/** One room as returned by `room_list` (and embedded in `room_open`). */
export interface NdmspcRoomInfo {
  /** Kubernetes resource name, e.g. `ndmspc-room-test`. */
  name: string;
  /** Client-chosen room id, e.g. `test`. */
  room: string;
  /** Latest ready Knative revision, when known. */
  revision: string;
  /** Epoch seconds of the last request that touched the room. */
  lastSeen: number;
  /** Knative Service `Ready` condition. */
  ready: boolean;
  /** Running pods of the latest revision (`0` when idle). */
  replicas: number;
  /** `replicas > 0`. */
  active: boolean;
  /** `preparing | ready | not ready | failed` (empty when the router omits it). */
  state: NdmspcRoomState | "";
  /** Whether the router is still creating the room. */
  preparing: boolean;
  /** Creation step, while `preparing`. */
  phase: NdmspcRoomPhase | "";
  /** Why a creation failed; empty otherwise. */
  error: string;
  /** Failure code, e.g. `no_capacity`. */
  code: string;
  /** Epoch seconds the creation began. */
  startedAt: number;
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
  /**
   * Who created the room, when the router knows: an email address or a user name. Absent for a room
   * created before ownership existed, or by a caller that identified itself to nobody.
   */
  owner?: string;
}

/** Payload of `room_list`. */
export interface NdmspcRoomList {
  rooms: NdmspcRoomInfo[];
  /** Idle TTL in seconds, after which a room is deleted. */
  ttl: number;
  /**
   * Whether the router answered this caller as an admin (its `NDMSPC_ROOM_ADMINS`), which is why the
   * list may hold rooms that are not theirs.
   *
   * The router is the one that decides; a view says so rather than keeping a second copy of the list.
   */
  admin?: boolean;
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
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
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
  /** The tokens that open the room; absent for a room that enforces nothing. */
  access?: NdmspcRoomAccess;
  /** Who the room belongs to, when the router knows (see {@link NdmspcRoomInfo.owner}). */
  owner?: string;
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
  /** Request timeout in milliseconds. Defaults to `15000`. */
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
  /** Seconds between automatic room-list refreshes (`0` = manual only). Defaults to `5`. */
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
  /**
   * Whether the router answered this view as an admin, when it has said so.
   *
   * The router is the one that holds the admin list, so its answer wins over what the view was
   * configured with - and `undefined` means it has not answered yet.
   */
  admin?: boolean;
  /** Whether the last refresh reached the router. */
  connected: boolean;
  /** Whether a mutating action (open/close/status/backup/restore) is in flight. */
  busy: boolean;
  /** What the in-flight action is doing, e.g. `creating test`. */
  busyLabel: string;
  /** Whether the automatic refresh is paused. */
  paused: boolean;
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
