/**
 * NDMSPC UI — single-room websocket types.
 *
 * These mirror the server's websocket protocol (`ndmspc/http/server/NWsHandler.h`):
 * the first-frame `authenticate` handshake, the `welcome`/`heartbeat`/`clients`
 * broadcasts, and the `WS_DATA` request/reply carried as an `ngnt_reply`.
 */
import type { NdmspcDialog } from "../dialog/types";

/**
 * How many automatic reconnect attempts are made before the client gives up.
 *
 * A room the platform rolled comes back on the first or second try, so the cap is well above that. A
 * room that was deleted never comes back, and retrying it for ever leaves the user waiting under a
 * dialog that only ever says "opening"; six attempts across the backoff schedule is about a minute —
 * long enough not to abandon a slow pod start, short enough to hand the decision back.
 *
 * Lives here rather than in the client because the session's own wait reads it, and a view needs the
 * same number to say how many tries it made.
 */
export const MAX_RECONNECT_ATTEMPTS = 6;

/** Lifecycle the websocket client reports. */
export type NdmspcWsPhase =
  | "idle" // not connected / intentionally disconnected
  | "connecting" // socket open, waiting to learn the server's auth mode
  | "authenticating" // authenticate frame sent, awaiting the server's ack
  | "ready" // traffic allowed: authenticated, or an anonymous server
  | "auth_error"; // authentication failed / sign-in required

/** An authentication failure, as the server reports it. */
export interface NdmspcWsError {
  /** Stable code, e.g. `authentication_required`, `invalid_token`, `token_expired`. */
  code: string;
  /** Human-readable message. */
  message: string;
  /** Whether retrying (with a fresh token) may succeed. */
  retryable: boolean;
}

/** One connected client, as reported by `heartbeat`/`clients`. */
export interface NdmspcWsClientInfo {
  wsId: number;
  username: string;
  connectedAt?: number;
}

/** One connected-client count sample, for the info panel's trend line. */
export interface NdmspcClientSample {
  /** Wall-clock milliseconds the count was reported. */
  timestamp: number;
  /** Connected client count at that moment. */
  count: number;
}

/**
 * One node of a session's combination tree: an action that was created.
 *
 * A group whose tools declare dependencies (`ngnt/open` → `ngnt/reshape` → …) is a pipeline, and a
 * session is a tree of instances of it — several opens, several reshapes under one open, and so on.
 * A node's `params` are the arguments it was created with; the live objects exist only for the
 * active combination (see `active`).
 */
export interface NdmspcCombinationNode {
  /** Server-assigned node id (e.g. `i3`). */
  id: string;
  /** The action's handler key (e.g. `ngnt/reshape`). */
  action: string;
  /** Display label: the first string argument, or the action's short name. */
  label: string;
  /** The arguments the action was created with. */
  params?: Record<string, unknown>;
  /** The node's own state (e.g. a drill-down `point`). */
  state?: Record<string, unknown>;
  /** The nodes created under this one. */
  children: NdmspcCombinationNode[];
}

/** A session's combination tree: the roots, and the currently active path. */
export interface NdmspcCombinations {
  /** The active combination: node ids from a root down to the live node. */
  active: string[];
  /** The root nodes of the tree (e.g. the opens). */
  roots: NdmspcCombinationNode[];
}

/**
 * The workspace schema the server republishes as actions run.
 *
 * One entry per action, keyed by its short name (`open`, `reshape`, …), each the action's JSON
 * schema carrying the `default`s the server currently holds — the file last opened, the levels last
 * used, the pads last drawn on. A form reads its starting values from here, so an action opens on
 * what the room would do again.
 */
export interface NdmspcWorkspace {
  /** The group the workspace's actions belong to (e.g. `ngnt`). */
  group?: string;
  /** The session the schemas belong to: one open file and the steps under it (`i1`, `i2`, …). */
  session?: string;
  /** One schema per action, keyed by its short name. */
  properties: Record<string, Record<string, unknown>>;
}

/**
 * Server resource usage derived from successive `heartbeat` payloads.
 *
 * The server reports CPU as cumulative seconds, so percentages and the core count
 * in use are deltas over the time between samples — hence {@link dtMs}. Absent
 * (`null`) until two heartbeats with a `system` block have arrived.
 */
export interface NdmspcServerStats {
  /**
   * The CPUs the server may use, as it reports them (`cpu_count`) or the browser's estimate.
   *
   * Inside a container that is the cgroup's quota, so it can be fractional (a room limited to 250m
   * reports 0.25) and often far below the machine's core count — which is what makes the percentages
   * below mean "of what this room was given" rather than "of the node".
   */
  numCpus: number;
  /** Cores in use over the sample, against those (`1.4/8`, `0.2/0.25`). */
  coresUsed: string;
  /** Total CPU usage, normalized by the CPU count (e.g. `37.2%`). */
  cpuTotal: string;
  /** User-space CPU usage. */
  cpuUser: string;
  /** Kernel-space CPU usage. */
  cpuSys: string;
  /** Milliseconds between the two samples the percentages were computed from. */
  dtMs: number;
}

/** A line in the room's message log. */
export interface NdmspcLogEntry {
  /** Wall-clock milliseconds. */
  at: number;
  /** `in` (received), `out` (sent), `info` or `error`. */
  kind: "in" | "out" | "info" | "error";
  /** Event name, or a short label for a non-frame entry. */
  event: string;
  /** Display text (usually compact JSON). */
  text: string;
}

/**
 * One of a room's sessions: the combination a tool opened, i.e. one open file and the steps under it.
 * A room can hold several at once - several browsers, several analyses - and shares one active one.
 */
export interface NdmspcSessionRef {
  /** The session's id (the root node of its combination), e.g. `i1`. */
  id: string;
  /** The tool group it belongs to (`ngnt`, `browser`, …). */
  group: string;
  /** What it is, for a picker: the file it opened. */
  label: string;
  /** The id it is identified by, apart from the name it is called — a short hash. */
  hash: string;
}

/**
 * The allowlist role the server gives a connection: an owner may write, a guest may only read.
 *
 * Sent on the `welcome`/`authenticated` frames (see NDMSPC_ALLOWED_USERS); the app runs the read-only
 * experience for a guest.
 */
export type NdmspcWsRole = "owner" | "guest";

/** Immutable snapshot returned by {@link NdmspcWsClient.getState}. */
export interface NdmspcWsState {
  /** Connection lifecycle. */
  phase: NdmspcWsPhase;
  /** Whether the server proved it requires authentication (null until known). */
  authEnabled: boolean | null;
  /** Username the server reported (`welcome`/`authenticated`). */
  username: string;
  /** The role the server reported (`welcome`/`authenticated`), or null until it says. */
  role: NdmspcWsRole | null;
  /** `phase === "ready"`. */
  connected: boolean;
  /**
   * Whether a connection that was asked for is being re-established after it was lost.
   *
   * A platform that bounds the lifetime of a request closes long-lived sockets routinely (Knative's
   * per-revision timeout), so the client reconnects on its own; a view uses this to tell a socket that
   * is coming back — keep what is on screen — from one that is genuinely down.
   */
  reconnecting: boolean;
  /**
   * Whether the automatic reconnect has given up.
   *
   * A socket the platform closes is retried on its own; a room that was deleted, or one whose pod
   * never comes back, is retried just as often and never answers. Rather than reconnecting for ever
   * under a wait dialog that keeps saying "opening", the client stops after
   * {@link MAX_RECONNECT_ATTEMPTS} and sets this, so a view can ask whether to try again.
   */
  reconnectExhausted: boolean;
  /** Host:port the socket is pointed at, for display. */
  endpoint: string;
  /** Epoch-ms of the last heartbeat. */
  lastHeartbeat: number | null;
  /** Last heartbeat payload. */
  heartbeat: Record<string, unknown> | null;
  /** Connected client count, when reported. */
  clients: number | null;
  /** Connected clients, when reported. */
  clientList: NdmspcWsClientInfo[];
  /** Connected-client count over time (newest last), for the info panel's trend. */
  clientHistory: NdmspcClientSample[];
  /** The session's combination tree, from `ngnt` payloads (null until reported). */
  combinations: NdmspcCombinations | null;
  /**
   * A dialog the room asked the UI to open (`payload.dialog`), or null when none is showing. The UI
   * renders its `schema` as a form and dispatches its `action` on submit; any tool may open one.
   */
  dialog: NdmspcDialog | null;
  /**
   * The workspace schema (the live form defaults), from `ngnt` payloads, **per tool group**.
   *
   * Kept per group rather than merged into one: two groups can publish a step under the same short
   * name (`ngnt/open`, `browser/open`), so one map would hand a group the other's live default — the
   * browser would open on the file ngnt had opened. A view reads only its own group's entry. A frame
   * that names no group lands under `""`.
   */
  workspaces: Record<string, NdmspcWorkspace>;
  /**
   * The tool group the room is looking at, as the server holds it ("" until it has said). One room is
   * one session, so the group is shared: changing it is told to the server (the `group` action) and
   * every client — including one that joins later — is answered the same group.
   */
  group: string;
  /**
   * The room's active session - the open file it shares - as the server holds it ("" until it has
   * said). Every client follows it: PATCHing the `session` action sets it for all of them.
   */
  activeSession: string;
  /** The room's sessions, one per open file, each with its group and label for a picker. */
  sessions: NdmspcSessionRef[];
  /**
   * Whether the room has reported its session list — even an empty one — over this connection.
   *
   * The list arrives in the frame a client is sent when it joins, which lands after the socket is
   * ready. Until then `sessions` is empty because nothing has been said yet, not because the room has
   * none; a view that starts a session for a group must wait for this, or it starts a second one
   * beside the room's own (the "browser 2" beside a restored "browser 1").
   */
  sessionsKnown: boolean;
  /** This client's `wsId`, from `welcome`. */
  selfId: number | null;
  /** Server start time (epoch ms), when reported. */
  serverStartedAt: number | null;
  /** Last failure; cleared by the next success. */
  error: NdmspcWsError | null;
  /** Capped, newest-last message log. */
  messages: NdmspcLogEntry[];
}

/** A parsed inbound websocket frame. */
export interface NdmspcWsFrame {
  /** The frame's `event`, or `""` when it carries none. */
  event: string;
  /** `requestId` echoed by an `ngnt_reply`. */
  requestId: string | null;
  /** `contentType` of an `ngnt_reply`. */
  contentType: string;
  /** The frame payload (already JSON-parsed). */
  payload: unknown;
  /** The whole frame, for a handler that needs more than the fields above. */
  raw: Record<string, unknown>;
}

/** Reply to a `WS_DATA` request. */
export interface NdmspcWsReply<T = unknown> {
  payload: T;
  contentType: string;
}

/** Options for {@link NdmspcWsClient.request}. */
export interface NdmspcWsRequestOptions {
  /** HTTP verb the server should route with (default `POST`). */
  method?: string;
  /** Handler path, e.g. `ngnt/open` (i.e. the tool name with `/` instead of `_`). */
  path: string;
  /** Raw query string. */
  query?: string;
  /** JSON request body. */
  payload?: unknown;
  /** Extra request headers (string values). */
  headers?: Record<string, string>;
  /**
   * Reply timeout in milliseconds. `0` or less means **no limit**: the request is waited for until it
   * answers, which is what a run of unknown length asks for (an import over a real sparse).
   */
  timeoutMs?: number;
  /**
   * Called with the id the request was sent under, before its reply. It is what lets a caller stop
   * waiting on it — see `NdmspcWsClient.cancel` — and, once the server supports it, ask the server to
   * stop the action too.
   */
  onRequestId?: (requestId: string) => void;
}

/** What a message handler may do with the client while handling a frame. */
export interface NdmspcHandlerContext {
  /** The client's state as the frame arrived (read-only). */
  state: NdmspcWsState;
  /** Merges a patch into the client's state (and notifies subscribers). */
  patch: (patch: Partial<NdmspcWsState>) => void;
  /** Appends a line to the message log. */
  log: (entry: NdmspcLogEntry) => void;
}

/**
 * A websocket message handler.
 *
 * The built-in handlers cover the generic events (`welcome`, `heartbeat`,
 * `clients`); a tool that needs its own handling contributes a handler whose
 * `match` selects its frames.
 */
export interface NdmspcMessageHandler {
  /** Short name, for debugging. */
  name: string;
  /** Whether this handler owns the frame. */
  match: (frame: NdmspcWsFrame) => boolean;
  /** Handles a frame this handler matched. */
  handle: (frame: NdmspcWsFrame, ctx: NdmspcHandlerContext) => void;
  /**
   * Whether this handler only *watches* the frame.
   *
   * A handler that claims a frame ends the search, so one added for its own benefit (a viewport
   * following the stream, say) would otherwise hide the built-in handler that reads the same frame.
   * An observing handler sees every frame it matches and the search goes on, so it can sit beside
   * the ones that own a frame instead of replacing them.
   */
  observe?: boolean;
}

/** Options for {@link NdmspcWsClient}. */
export interface NdmspcWsClientOptions {
  /** The full websocket URL (see `roomWsUrl`). */
  wsUrl: string;
  /** Supplies the bearer token for the `authenticate` frame, read at connect time. */
  getToken?: () => string | null;
  /** Extra handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /** How long to wait for the server's authentication ack. Defaults to `10000`. */
  authTimeoutMs?: number;
  /** Cap on the message log. Defaults to `100`. */
  maxLogEntries?: number;
}
