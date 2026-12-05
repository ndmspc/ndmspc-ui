/**
 * NDMSPC UI — single-room websocket client.
 *
 * Owns one connection to an NDMSPC room: it opens the socket, runs the
 * first-frame authentication handshake (`ndmspc/http/server/NWsHandler.h`),
 * reports connection info (phase, heartbeat, clients), sends `WS_DATA`
 * requests and resolves their `ngnt_reply`, and dispatches inbound frames to a
 * handler registry.
 *
 * Framework-agnostic: usable without React via `getState()` / `subscribe()`.
 * React binds to it through `useNdmspcRoom`.
 */
import { randomUUID } from "../compatibility/cryptoCompatibility";
import { defaultHandlers, wsRoleOf } from "./handlers";
import { MAX_RECONNECT_ATTEMPTS } from "./types";
import type {
  NdmspcHandlerContext,
  NdmspcLogEntry,
  NdmspcMessageHandler,
  NdmspcWsClientOptions,
  NdmspcWsFrame,
  NdmspcWsPhase,
  NdmspcWsReply,
  NdmspcWsRequestOptions,
  NdmspcWsState,
} from "./types";

/** How long to wait for an anonymous `welcome` before assuming auth is required. */
const CONNECTED_GRACE_MS = 2_500;
const DEFAULT_AUTH_TIMEOUT_MS = 10_000;
/**
 * How long to wait for an action's reply.
 *
 * An **hour**, not five minutes: a reshape, a map or an import over a real tree is not a request that
 * answers quickly, and reporting "nothing answered" while the room is still working is worse than
 * waiting. The wait is not the only way out of a long run — the activity overlay's Cancel stops waiting
 * at once, and asks the room to stop the action — so a generous limit costs nothing but a bounded wait on
 * something that will never answer.
 *
 * A caller that wants its own limit passes `timeoutMs` on the request, or through
 * {@link NdmspcRoomSessionOptions.timeoutMs}. A run whose length is not known — an import over a sparse
 * of unknown size — passes `0`, which waits **without a limit** rather than giving up on work in progress.
 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 3_600_000;
/** How many frames the message log keeps; older ones fall off the front. */
const DEFAULT_MAX_LOG_ENTRIES = 100;
// How long the server may be silent before the connection is taken for lost. It sends a heartbeat
// every few seconds, so this is several missed ones - long enough not to fire on a slow moment.
const LIVENESS_MS = 30_000;

/** Events an anonymous server sends right after the socket opens. */
const ANONYMOUS_EVENTS = new Set(["welcome", "heartbeat", "clients"]);

/** A request/reply failure (transport, timeout, or a `_404_` reply). */
export class NdmspcWsRequestError extends Error {
  /** Stable code, when one applies (`not_found`, …). */
  readonly code: string;

  constructor(message: string, code = "") {
    super(message);
    this.name = "NdmspcWsRequestError";
    this.code = code;
  }
}

/** The code a locally cancelled request is rejected with (see {@link NdmspcWsClient.cancel}). */
export const CANCELLED_REQUEST_CODE = "cancelled";

interface PendingRequest {
  resolve: (reply: NdmspcWsReply) => void;
  reject: (error: Error) => void;
  /**
   * The timer that gives up on the reply, when the request has one. A request that may take as long as it
   * takes — an import over a real sparse — has none: it is waited for until it answers.
   */
  timer?: ReturnType<typeof setTimeout> | undefined;
}

export class NdmspcWsClient {
  private readonly wsUrl: string;
  private readonly endpoint: string;
  private readonly authTimeoutMs: number;
  private readonly maxLogEntries: number;
  private frameObserver?: (frame: NdmspcWsFrame) => void;
  private getToken: () => string | null;
  /** The handlers consulted, in order (see {@link rebuildHandlers}). */
  private handlers: NdmspcMessageHandler[] = [];
  /** Handlers added with {@link addHandler}; they outlive a {@link setHandlers} call. */
  private extraHandlers: NdmspcMessageHandler[] = [];
  /** The caller-supplied handlers (from the options, or the last {@link setHandlers}). */
  private baseHandlers: NdmspcMessageHandler[] = [];

  private socket: WebSocket | null = null;
  private snapshot: NdmspcWsState;
  private readonly listeners = new Set<() => void>();
  private readonly pending = new Map<string, PendingRequest>();
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private ackTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending reconnect of a socket that was lost while a connection was wanted. */
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Lost connections in a row, which is what the reconnect delay backs off with. */
  private reconnectAttempts = 0;
  /** Fires when the server has said nothing for too long (see {@link armLiveness}). */
  private livenessTimer: ReturnType<typeof setTimeout> | null = null;
  /** Token of the last `authenticate`, so a re-auth with the same one is skipped. */
  private attemptToken: string | null = null;
  /**
   * Whether a connection is wanted: set by `connect()`, cleared by
   * `disconnect()`. Only a wanted socket is re-opened when a token arrives, so a
   * session told not to connect — or one the user disconnected — is not brought
   * back up by the next token refresh.
   */
  private wanted = false;

  constructor(options: NdmspcWsClientOptions) {
    this.wsUrl = options.wsUrl;
    this.endpoint = displayEndpoint(options.wsUrl);
    this.getToken = options.getToken ?? (() => null);
    this.authTimeoutMs = options.authTimeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS;
    this.maxLogEntries = options.maxLogEntries ?? DEFAULT_MAX_LOG_ENTRIES;
    this.baseHandlers = options.handlers ?? [];
    this.rebuildHandlers();
    this.snapshot = Object.freeze({ ...INITIAL_STATE, endpoint: this.endpoint });
  }

  /** The websocket URL in use (for display). */
  get url(): string {
    return this.wsUrl;
  }

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcWsState => this.snapshot;

  /** Subscribes to state changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Replaces the token provider, e.g. when the signed-in user changes. */
  setTokenProvider = (provider: (() => string | null) | undefined): void => {
    this.getToken = provider ?? (() => null);
  };

  /** Replaces the caller-supplied handlers (built-ins always follow them). */
  setHandlers = (handlers: NdmspcMessageHandler[] | undefined): void => {
    this.baseHandlers = handlers ?? [];
    this.rebuildHandlers();
  };

  /** Observe decoded frames after dispatch, including frames claimed by a handler. */
  setFrameObserver = (observer?: (frame: NdmspcWsFrame) => void): void => {
    this.frameObserver = observer;
  };

  /** Close the dialog a tool opened (its submit and its cancel both do). */
  clearDialog = (): void => {
    if (this.snapshot.dialog !== null) this.setState({ dialog: null });
  };

  /**
   * Add a handler ahead of the session's own, and keep it across {@link setHandlers} calls.
   * @returns A call that removes it again.
   */
  addHandler = (handler: NdmspcMessageHandler): (() => void) => {
    this.extraHandlers = [...this.extraHandlers, handler];
    this.rebuildHandlers();
    return () => {
      this.extraHandlers = this.extraHandlers.filter((candidate) => candidate !== handler);
      this.rebuildHandlers();
    };
  };

  /** The handlers consulted, in order: added ones, the caller's, then the built-ins. */
  private rebuildHandlers(): void {
    this.handlers = [...this.extraHandlers, ...this.baseHandlers, ...defaultHandlers()];
  }

  /** Opens the socket (idempotent while connecting or connected). */
  connect = (): void => {
    this.wanted = true;
    if (this.isOpen() || this.socket?.readyState === WebSocket.CONNECTING) return;
    this.clearTimers();
    this.attemptToken = null;
    this.setPhase("connecting", {
      authEnabled: null,
      username: "",
      role: null,
      error: null,
    });
    this.logEntry("info", "connect", `connecting to ${this.endpoint}`);

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.wsUrl);
    } catch (error) {
      this.fail("connect", messageOf(error));
      return;
    }
    this.socket = socket;
    socket.onopen = () => this.onOpen();
    socket.onmessage = (event) => this.onMessage(event.data);
    socket.onerror = () => this.onError();
    socket.onclose = () => this.onClose();
  };

  /** Forgets the message log collected so far; the connection and its data are untouched. */
  clearMessages = (): void => {
    if (this.snapshot.messages.length > 0) this.setState({ messages: [] });
  };

  /** Closes the socket and drops every in-flight request. */
  disconnect = (): void => {
    this.wanted = false;
    this.clearTimers();
    this.attemptToken = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // Already closing: nothing to do.
      }
    }
    this.rejectPending("Disconnected");
    this.logEntry("info", "disconnect", "disconnected");
    // A disconnect is the user's own doing: nothing is coming back, so this is a real drop.
    this.setPhase("idle", {
      authEnabled: this.snapshot.authEnabled,
      username: "",
      role: null,
      error: null,
      reconnecting: false,
      // And the form defaults it published, which are the room's answer to "what does this step open on":
      // the room comes back with them, so keeping a stale one is what would seed a form from a room in
      // another state (a file that is no longer open).
      workspaces: {},
    });
  };

  /** Closes the socket and drops all listeners (a later `connect()` still works). */
  dispose = (): void => {
    this.disconnect();
    this.frameObserver = undefined;
    this.listeners.clear();
  };

  /**
   * Re-runs the authentication handshake with the current (or given) token — used
   * when the auth service refreshes it, or when a sign-in follows an auth error.
   */
  reauthenticate = (token?: string): void => {
    const next = (token ?? this.currentToken()).trim();
    if (next === "") return;
    if (this.snapshot.phase === "ready" && this.attemptToken === next) return;
    if (this.isOpen()) {
      this.authenticate(next);
      return;
    }
    // Reconnecting here is only right for a connection that was asked for: a
    // manual disconnect, or a session that never connected, must stay down.
    if (this.wanted) this.connect();
  };

  /** Sends a raw frame; returns whether it was handed to the socket. */
  send = (frame: Record<string, unknown>): boolean => {
    const ok = this.sendRaw(frame);
    if (ok) this.logEntry("out", "frame", summarize(frame));
    return ok;
  };

  /**
   * Sends a `WS_DATA` request and resolves with the matching `ngnt_reply`.
   *
   * @throws {NdmspcWsRequestError} when not connected/ready, or on timeout.
   */
  request = <T = unknown>(options: NdmspcWsRequestOptions): Promise<NdmspcWsReply<T>> => {
    const { method = "POST", path, query, payload, headers } = options;
    if (!this.isOpen()) {
      return Promise.reject(new NdmspcWsRequestError(`Not connected to ${this.endpoint}`));
    }
    if (this.snapshot.phase !== "ready") {
      return Promise.reject(
        new NdmspcWsRequestError(
          this.snapshot.error?.message ?? "The connection is not ready",
          this.snapshot.error?.code,
        ),
      );
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const requestId = randomUUID();
    return new Promise<NdmspcWsReply<T>>((resolve, reject) => {
      // A request that names no limit (`timeoutMs <= 0`) is waited for until it answers: a run can take
      // longer than any timeout worth writing — an import over a real sparse does — and giving up on it
      // while the room is still working would only lose the reply. Cancel stays the way out.
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(requestId);
              reject(
                new NdmspcWsRequestError(`No reply for ${method} ${path} within ${timeoutMs} ms`),
              );
            }, timeoutMs)
          : undefined;

      this.pending.set(requestId, {
        resolve: resolve as (reply: NdmspcWsReply) => void,
        reject,
        timer,
      });

      // Hand the id out before sending, so a caller can cancel what it is about to wait on.
      if (options.onRequestId !== undefined) {
        try {
          options.onRequestId(requestId);
        } catch {
          // A caller's bookkeeping must not break the request it is watching.
        }
      }

      const frame: Record<string, unknown> = { requestId, method, path };
      if (query !== undefined) frame["query"] = query;
      if (payload !== undefined) frame["payload"] = payload;
      if (headers !== undefined) frame["headers"] = headers;

      if (!this.sendRaw(frame)) {
        if (timer !== undefined) clearTimeout(timer);
        this.pending.delete(requestId);
        reject(new NdmspcWsRequestError(`Cannot send ${method} ${path}`));
        return;
      }
      this.logEntry("out", "request", `${method} ${path}`);
    });
  };

  /**
   * Stops waiting on an in-flight request: drops its pending entry and rejects it with a
   * {@link CANCELLED_REQUEST_CODE} error. Nothing is sent to the server — the action may still be
   * running there (see the cancellation proposal); this only releases the caller.
   *
   * @returns Whether a request with that id was still in flight.
   */
  cancel = (requestId: string): boolean => {
    const entry = this.pending.get(requestId);
    if (entry === undefined) return false;
    clearTimeout(entry.timer);
    this.pending.delete(requestId);
    this.logEntry("info", "cancel", `request ${requestId} cancelled`);
    entry.reject(new NdmspcWsRequestError("Cancelled", CANCELLED_REQUEST_CODE));
    return true;
  };

  /**
   * Stops waiting on every in-flight request, each rejected as cancelled (the same code {@link cancel}
   * uses, so the caller's `invoke` finishes quietly rather than reporting a failure). Used when the
   * room the requests were sent to is gone - they can never be answered.
   */
  cancelAll = (): void => {
    for (const id of [...this.pending.keys()]) this.cancel(id);
  };

  // -------------------------------------------------------------------------
  // Socket events
  // -------------------------------------------------------------------------

  private onOpen(): void {
    this.clearTimers();
    // A connection is up again: the next loss starts backing off from the short delay.
    this.reconnectAttempts = 0;
    this.armLiveness();
    this.setPhase("connecting", { authEnabled: null, username: "", role: null, error: null });
    // An anonymous server welcomes us at once; an auth-enabled one stays silent,
    // so the grace period is what tells the two apart without an HTTP probe.
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null;
      this.afterGrace();
    }, CONNECTED_GRACE_MS);
  }

  private afterGrace(): void {
    if (this.snapshot.phase !== "connecting") return;
    const token = this.currentToken();
    if (token !== "") {
      this.authenticate(token);
      return;
    }
    this.setPhase("auth_error", {
      authEnabled: true,
      error: {
        code: "authentication_required",
        message: "This server requires sign-in. Sign in to connect.",
        retryable: true,
      },
    });
  }

  private onMessage(data: unknown): void {
    if (typeof data !== "string" || data === "") return;
    // Anything at all from the server - a heartbeat included - is what says the connection is alive.
    this.armLiveness();
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      this.logEntry("in", "raw", data);
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return;
    const raw = parsed as Record<string, unknown>;

    const event = typeof raw["event"] === "string" ? raw["event"] : "";
    const requestId = typeof raw["requestId"] === "string" ? raw["requestId"] : null;
    const contentType = typeof raw["contentType"] === "string" ? raw["contentType"] : "";
    const frame: NdmspcWsFrame = { event, requestId, contentType, payload: raw["payload"], raw };

    this.logEntry("in", event || "frame", summarize(raw));

    // Authentication transitions are the client's own, before dispatch.
    if (event === "authenticated") {
      this.clearTimers();
      const payload = objectOf(frame.payload);
      const username = typeof payload["username"] === "string" ? payload["username"] : "";
      const role = wsRoleOf(payload);
      this.setPhase("ready", {
        authEnabled: true,
        error: null,
        ...(username === "" ? {} : { username }),
        ...(role === null ? {} : { role }),
      });
    } else if (event === "authentication_error") {
      this.clearTimers();
      const payload = objectOf(frame.payload);
      this.setPhase("auth_error", {
        authEnabled: true,
        error: {
          code: typeof payload["code"] === "string" ? payload["code"] : "unknown",
          message:
            typeof payload["message"] === "string" ? payload["message"] : "Authentication failed",
          retryable: payload["retryable"] === true,
        },
      });
    } else if (event !== "" && ANONYMOUS_EVENTS.has(event) && this.snapshot.phase !== "ready") {
      // A welcome/heartbeat/clients before `ready` means the server has no auth.
      this.clearTimers();
      this.setPhase("ready", { authEnabled: false, error: null });
    }

    if (event === "message_reply") this.settle(requestId, frame);

    try {
      this.dispatch(frame);
    } finally {
      try {
        this.frameObserver?.(frame);
      } catch {
        this.logEntry("error", "frame-observer", "Could not forward the decoded frame.");
      }
    }
  }

  private onError(): void {
    this.logEntry("error", "error", "websocket error");
    const phase = this.snapshot.phase;
    if (phase === "ready" || phase === "idle" || phase === "auth_error") return;
    // A socket that cannot be reached is not an authentication problem, and saying it was one left the
    // room on a sign-in it could not use. It is recorded as what it is, and the phase is left for
    // `onClose` to settle - which is also what lets the reconnect happen.
    this.setState({
      error: { code: "connection_failed", message: "WebSocket error.", retryable: true },
    });
  }

  private onClose(): void {
    this.clearTimers();
    this.socket = null;
    this.rejectPending("Connection closed");
    this.logEntry("info", "close", "connection closed");
    // An authentication failure stays on screen; a plain close goes idle.
    if (this.snapshot.phase === "auth_error") return;
    // The connection is gone, so the defaults it seeded a form with go with it: a room that comes back
    // publishes its own, and a stale one would open a step on a value the room no longer has.
    this.setPhase("idle", { username: "", role: null, workspaces: {} });
    // A connection that was asked for is asked for again: the router is restarted (a rollout
    // replaces its pod) or replaced, and a view that watched it has to come back without anyone
    // reloading the page. `wanted` is what tells a deliberate disconnect - which must stay down -
    // from a socket that was simply lost.
    if (this.wanted) this.scheduleReconnect();
  }

  /**
   * Watches for the server going quiet.
   *
   * The server sends a heartbeat every few seconds, so silence for much longer means the socket is
   * gone even though the browser has not said so - the half-open connection a killed pod or a
   * dropped network leaves behind. Without this the connection would sit "ready" for ever and the
   * view would hold a list that is no longer being pushed to it.
   */
  private armLiveness(): void {
    this.clearLiveness();
    this.livenessTimer = setTimeout(() => {
      this.livenessTimer = null;
      this.logEntry("info", "timeout", "nothing from the server; treating the connection as lost");
      const socket = this.socket;
      try {
        socket?.close();
      } catch {
        // Already closing.
      }
      this.onClose();
    }, LIVENESS_MS);
  }

  private clearLiveness(): void {
    if (this.livenessTimer !== null) {
      clearTimeout(this.livenessTimer);
      this.livenessTimer = null;
    }
  }

  /**
   * Reconnects a lost socket, backing off so a router that is not there yet is not hammered.
   *
   * The delay doubles up to half a minute, and resets once a connection is open, so a restarted
   * router is picked up in a second or so while a long outage costs one attempt every 30s.
   *
   * It does not go on for ever. A room that was deleted, or one whose pod never comes back, answers
   * nothing however often it is asked, and retrying it silently leaves the user under a wait dialog
   * that only ever says "opening". After {@link MAX_RECONNECT_ATTEMPTS} the client stops and says so
   * (`reconnectExhausted`), which is what lets a view ask whether to try again.
   */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setState({ reconnecting: false, reconnectExhausted: true });
      this.logEntry(
        "error",
        "retry",
        `gave up after ${MAX_RECONNECT_ATTEMPTS} attempts — the room may no longer exist`,
      );
      return;
    }
    const delay = Math.min(30000, 1000 * 2 ** this.reconnectAttempts);
    this.reconnectAttempts += 1;
    // A socket that is coming back is not a drop: a view keeps what the connection had rather than
    // blinking to its empty state, and the data is replaced in place once the connection is up again.
    this.setState({ reconnecting: true, reconnectExhausted: false });
    this.logEntry("info", "retry", `reconnecting in ${delay} ms`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.wanted) this.connect();
    }, delay);
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private authenticate(token: string): void {
    if (!this.isOpen()) return;
    this.clearTimers();
    // A second authenticate with a different token is the token-refresh path the
    // server documents; the first one is the initial handshake.
    const refreshing = this.attemptToken !== null && this.attemptToken !== token;
    this.attemptToken = token;
    // Keep a live connection in `ready` (don't flicker to `authenticating` on a refresh).
    if (this.snapshot.phase !== "ready") {
      this.setPhase("authenticating", { authEnabled: true, error: null });
    }
    this.logEntry("out", "authenticate", refreshing ? "token refreshed" : "token sent");
    this.ackTimer = setTimeout(() => {
      this.ackTimer = null;
      if (this.snapshot.phase === "authenticating") {
        this.setPhase("auth_error", {
          error: {
            code: "authentication_timeout",
            message: "Authentication timed out.",
            retryable: true,
          },
        });
      }
    }, this.authTimeoutMs);
    this.sendRaw({ event: "authenticate", token });
  }

  private settle(requestId: string | null, frame: NdmspcWsFrame): void {
    if (requestId === null) return;
    const entry = this.pending.get(requestId);
    if (entry === undefined) return;
    clearTimeout(entry.timer);
    this.pending.delete(requestId);
    // The server echoes `_404_` as the content type when the handler set 404.
    if (frame.contentType === "_404_") {
      entry.reject(new NdmspcWsRequestError("The room answered 404 for that request", "not_found"));
      return;
    }
    entry.resolve({ payload: frame.payload, contentType: frame.contentType });
  }

  private dispatch(frame: NdmspcWsFrame): void {
    const ctx: NdmspcHandlerContext = {
      state: this.snapshot,
      patch: (patch) => this.setState(patch),
      log: (entry: NdmspcLogEntry) => this.appendLog(entry),
    };
    for (const handler of this.handlers) {
      if (!handler.match(frame)) continue;
      try {
        handler.handle(frame, ctx);
      } catch (error) {
        this.logEntry("error", handler.name, messageOf(error));
      }
      // An observing handler only watches: the search goes on, so the handler that owns the frame
      // still runs. The first handler that claims it ends the search.
      if (handler.observe !== true) return;
    }
  }

  private rejectPending(message: string): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new NdmspcWsRequestError(message));
      this.pending.delete(id);
    }
  }

  private currentToken(): string {
    try {
      return (this.getToken() ?? "").trim();
    } catch {
      return "";
    }
  }

  private isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  private sendRaw(frame: Record<string, unknown>): boolean {
    if (!this.isOpen()) return false;
    try {
      this.socket!.send(JSON.stringify(frame));
      return true;
    } catch {
      return false;
    }
  }

  private clearTimers(): void {
    if (this.graceTimer !== null) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    if (this.ackTimer !== null) {
      clearTimeout(this.ackTimer);
      this.ackTimer = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearLiveness();
  }

  private fail(event: string, message: string): void {
    this.logEntry("error", event, message);
    // The same for a connection that never got as far as a socket - a bad URL, say. Nothing will fire a
    // close for it, so the phase is settled here and the retry asked for here.
    this.setPhase("idle", {
      error: { code: "connection_failed", message, retryable: true },
    });
    if (this.wanted) this.scheduleReconnect();
  }

  private appendLog = (entry: NdmspcLogEntry): void => {
    const messages = [...this.snapshot.messages, entry];
    const overflow = messages.length - this.maxLogEntries;
    if (overflow > 0) messages.splice(0, overflow);
    this.setState({ messages });
  };

  private logEntry = (kind: NdmspcLogEntry["kind"], event: string, text: string): void => {
    this.appendLog({ at: Date.now(), kind, event, text });
  };

  private setPhase(phase: NdmspcWsPhase, patch: Partial<NdmspcWsState> = {}): void {
    this.setState({ ...patch, phase });
  }

  private setState(patch: Partial<NdmspcWsState>): void {
    const next = { ...this.snapshot, ...patch };
    if (patch.phase !== undefined) {
      next.connected = patch.phase === "ready";
      // Reaching `ready` means the connection is back, so whatever reconnect was pending is done.
      // (It stays set while the socket is connecting/authenticating, so a view does not blink between
      // the close and the handshake that follows it.)
      if (patch.phase === "ready") next.reconnecting = false;
      // Touching the socket again (a manual Connect, a reconnect that got through or a deliberate
      // disconnect) is a fresh start for the retry budget, so a room that was given up on can be
      // asked for again without the caller having to reset anything.
      if (patch.phase === "connecting" || patch.phase === "idle") next.reconnectExhausted = false;
    }
    this.snapshot = Object.freeze(next);
    for (const listener of this.listeners) listener();
  }
}

const INITIAL_STATE: NdmspcWsState = {
  phase: "idle",
  authEnabled: null,
  username: "",
  role: null,
  connected: false,
  reconnecting: false,
  reconnectExhausted: false,
  endpoint: "",
  lastHeartbeat: null,
  heartbeat: null,
  clients: null,
  clientList: [],
  clientHistory: [],
  combinations: null,
  dialog: null,
  workspaces: {},
  group: "",
  activeSession: "",
  sessions: [],
  sessionsKnown: false,
  selfId: null,
  serverStartedAt: null,
  error: null,
  messages: [],
};

/** `host/path` of a websocket URL, for a compact display. */
function displayEndpoint(wsUrl: string): string {
  try {
    const parsed = new URL(wsUrl, globalThis.location?.origin ?? "http://localhost");
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return wsUrl;
  }
}

function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** Compact JSON for the message log. Kept whole — the log is capped by how many frames it holds, not
 *  by how big one of them is. */
function summarize(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
