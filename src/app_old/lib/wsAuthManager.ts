import { brokerManagerGet } from "@ndmspc/ndmvr";
import { env } from "@/lib/utils/runtimeEnv";
import { client as keycloakClient } from "../hooks/useAuth";
import { useConnectionStore } from "../store/useConnectionStore";

/**
 * Client-side implementation of the NDMSPC WebSocket authentication protocol
 * (server side: http/NWsHandler.cxx in the ndmspc repo).
 *
 * When the server is started with OIDC/Keycloak authentication enabled, a newly
 * opened WebSocket is *pending* until the client sends, as its first frame:
 *
 *   { "event": "authenticate", "token": "<keycloak-access-token>" }
 *
 * Only after the server replies
 *
 *   { "event": "authenticated", "payload": { "username", "expiresAt" } }
 *
 * does it send `welcome`, `clients`, heartbeats and start honouring WS_DATA
 * request/reply traffic. Anything else sent while pending makes the server
 * answer `authentication_error` and close the socket.
 *
 * So "socket open" (the broker's raw `connected`) only means *connecting* here.
 * Traffic is allowed once the manager reaches `ready`: authenticated against an
 * auth-enabled server, or plain-open against an anonymous one. Anonymous
 * servers announce themselves by sending `welcome` (and heartbeats) right after
 * the socket opens - auth-enabled servers stay silent until authenticated - so
 * a short grace period distinguishes the two without needing a CORS-prone HTTP
 * probe. The manager also re-authenticates when the Keycloak token is refreshed
 * (same JWT `sub` required) and surfaces errors so the UI can ask for sign-in.
 */

export type WsAuthPhase =
  | "idle" // not managed / intentionally disconnected
  | "connecting" // socket open, waiting to learn the server's auth mode
  | "authenticating" // authenticate frame sent, awaiting server ack
  | "ready" // traffic allowed: authenticated OR anonymous server
  | "auth_error"; // authentication failed / sign-in required

export type WsAuthErrorCode =
  | "authentication_required"
  | "authentication_timeout"
  | "invalid_authentication_message"
  | "invalid_token"
  | "token_expired"
  | "invalid_issuer"
  | "invalid_audience"
  | "unsupported_algorithm"
  | "unknown_key"
  | "provider_unavailable"
  | "identity_change_not_allowed"
  | "not_logged_in"
  | "unknown";

export interface WsAuthError {
  code: WsAuthErrorCode;
  message: string;
  retryable: boolean;
}

export interface WsAuthState {
  phase: WsAuthPhase;
  /** True once the server proved it requires auth (authenticated/auth_error). */
  authEnabled: boolean | null;
  /** Username reported by the server in the `authenticated` event. */
  username?: string;
  /** Server-reported token expiry (ms epoch). */
  expiresAt?: number;
  /** Set in the auth_error phase. */
  error?: WsAuthError;
}

export type WsAuthListener = (state: WsAuthState, url: string) => void;

const CONNECTED_GRACE_MS = 2_500; // wait for anonymous welcome before authenticating
const AUTH_ACK_TIMEOUT_MS = 10_000;
const TOKEN_WATCH_INTERVAL_MS = 5_000;
const MAX_AUTH_ATTEMPTS_WITH_SAME_TOKEN = 3;

const ANONYMOUS_EVENTS = new Set(["welcome", "heartbeat", "clients"]);

function hasKeycloakConfig(): boolean {
  return Boolean(
    env("VITE_KEYCLOAK_URL") &&
      env("VITE_KEYCLOAK_REALM") &&
      env("VITE_KEYCLOAK_CLIENT")
  );
}

function authError(code: string, message: string, retryable: boolean): WsAuthError {
  return { code: code as WsAuthErrorCode, message, retryable };
}

interface BrokerFrame {
  _brokerEvent?: boolean;
  type?: string;
  url?: string;
  event?: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

function parseFrame(raw: unknown): BrokerFrame | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as BrokerFrame) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Per-url state
// ---------------------------------------------------------------------------

interface RuntimeState extends WsAuthState {
  /** Token used for the last authenticate attempt. */
  attemptedToken?: string;
  /** Consecutive authenticate attempts with the same token. */
  sameTokenAttempts: number;
  /** Cached immutable public snapshot - stable reference for useSyncExternalStore. */
  snapshot: WsAuthState;
}

/** Stable snapshot returned for urls that are not (or no longer) managed. */
const IDLE_SNAPSHOT: WsAuthState = Object.freeze({
  phase: "idle",
  authEnabled: null,
});

function makeSnapshot(state: RuntimeState): WsAuthState {
  return {
    phase: state.phase,
    authEnabled: state.authEnabled,
    username: state.username,
    expiresAt: state.expiresAt,
    error: state.error,
  };
}

/** Same public shape? If so we can keep the previous snapshot reference. */
function sameSnapshot(a: WsAuthState, b: WsAuthState): boolean {
  return (
    a.phase === b.phase &&
    a.authEnabled === b.authEnabled &&
    a.username === b.username &&
    a.expiresAt === b.expiresAt &&
    a.error?.code === b.error?.code &&
    a.error?.message === b.error?.message &&
    a.error?.retryable === b.error?.retryable
  );
}

const runtime = new Map<string, RuntimeState>();
const listeners = new Set<WsAuthListener>();
const graceTimers = new Map<string, number>();
const ackTimers = new Map<string, number>();
const reconnectAfterClose = new Set<string>(); // url -> broker close is ours
let tokenWatchTimer: number | null = null;
let tokenWatchActive = false;
let subscribedToBroker = false;
let activeUrl: string | null = null;

function emit(url: string) {
  const state = runtime.get(url);
  if (!state) return;
  // Pass the cached immutable snapshot (stable reference) to listeners.
  listeners.forEach((listener) => listener(state.snapshot, url));
}

function setPhase(url: string, phase: WsAuthPhase, patch: Partial<RuntimeState> = {}) {
  const current = runtime.get(url) ?? runtimeState();
  const next: RuntimeState = { ...current, ...patch, phase };
  // Refresh the cached snapshot only when the public state actually changed.
  const candidate = makeSnapshot(next);
  next.snapshot = current.snapshot && sameSnapshot(current.snapshot, candidate)
    ? current.snapshot
    : candidate;
  runtime.set(url, next);
  syncStore(next, url);
  emit(url);
}

function syncStore(state: RuntimeState, url: string) {
  if (activeUrl !== null && activeUrl !== url) return;
  const store = useConnectionStore.getState();
  switch (state.phase) {
    case "ready":
      store.setWsConnection({
        wsConnected: true,
        wsConnecting: false,
        wsAuthRequired: false,
        wsAuthError: null,
      });
      break;
    case "connecting":
    case "authenticating":
      store.setWsConnection({
        wsConnected: false,
        wsConnecting: true,
        wsAuthRequired: false,
        wsAuthError: null,
      });
      break;
    case "auth_error":
      store.setWsConnection({
        wsConnected: false,
        wsConnecting: false,
        wsAuthRequired:
          state.error?.code === "authentication_required" || state.error?.code === "not_logged_in",
        wsAuthError: state.error ?? null,
      });
      break;
    case "idle":
    default:
      store.setWsConnection({
        wsConnected: false,
        wsConnecting: false,
        wsAuthRequired: false,
        wsAuthError: null,
      });
      break;
  }
}

function clearTimers(url: string) {
  const grace = graceTimers.get(url);
  if (grace !== undefined) {
    window.clearTimeout(grace);
    graceTimers.delete(url);
  }
  const ack = ackTimers.get(url);
  if (ack !== undefined) {
    window.clearTimeout(ack);
    ackTimers.delete(url);
  }
}

function clearAllTimers(url: string) {
  clearTimers(url);
  reconnectAfterClose.delete(url);
}

// ---------------------------------------------------------------------------
// Token watching (Keycloak refresh / late login)
// ---------------------------------------------------------------------------

function ensureTokenWatcher() {
  if (tokenWatchActive) return;
  if (!hasKeycloakConfig()) return;
  tokenWatchActive = true;
  tokenWatchTimer = window.setInterval(() => {
    if (!activeUrl) return;
    const state = runtime.get(activeUrl);
    if (!state) return;
    const token = keycloakClient.token ?? null;
    const tokenChanged = typeof token === "string" && token !== state.attemptedToken;
    if (!tokenChanged) return;

    if (state.phase === "auth_error") {
      // New/changed token available (e.g. user just signed in): retry.
      reauthenticate(activeUrl, token);
    } else if (state.phase === "ready" && state.authEnabled === true) {
      // Keycloak refreshed the token in place: refresh the ws identity too.
      reauthenticate(activeUrl, token);
    } else if (state.phase === "idle" && state.authEnabled === true) {
      // Broker gave up reconnecting after an auth-failure close; a token is
      // now available, so bring the connection back up.
      reauthenticate(activeUrl, token);
    }
  }, TOKEN_WATCH_INTERVAL_MS);
}

function stopTokenWatcher() {
  if (tokenWatchTimer !== null) {
    window.clearInterval(tokenWatchTimer);
    tokenWatchTimer = null;
  }
  tokenWatchActive = false;
}

// ---------------------------------------------------------------------------
// Protocol actions
// ---------------------------------------------------------------------------

function performAuthenticate(url: string, token: string) {
  const broker = brokerManagerGet().getBrokerByUrl(url, false);
  if (!broker || !broker.ws || broker.ws.readyState !== WebSocket.OPEN) return;

  const state = runtime.get(url);
  const attempts =
    state && state.attemptedToken === token ? state.sameTokenAttempts + 1 : 1;
  if (attempts > MAX_AUTH_ATTEMPTS_WITH_SAME_TOKEN) {
    setPhase(url, "auth_error", {
      authEnabled: true,
      error: authError("invalid_token", "Sign-in could not be verified. Please sign in again.", true),
    });
    return;
  }

  clearTimers(url);
  runtime.set(url, { ...(state ?? runtimeState()), attemptedToken: token, sameTokenAttempts: attempts });
  setPhase(url, "authenticating", { authEnabled: true, error: undefined, attemptedToken: token, sameTokenAttempts: attempts });

  ackTimers.set(
    url,
    window.setTimeout(() => {
      ackTimers.delete(url);
      const fresh = runtime.get(url);
      if (fresh?.phase === "authenticating") {
        setPhase(url, "auth_error", {
          error: authError("authentication_timeout", "Authentication timed out. Retrying…", true),
        });
      }
    }, AUTH_ACK_TIMEOUT_MS)
  );

  try {
    broker.send(JSON.stringify({ event: "authenticate", token }));
  } catch {
    setPhase(url, "auth_error", {
      error: authError("unknown", "Failed to send the authentication request.", true),
    });
  }
}

function runtimeState(): RuntimeState {
  return {
    phase: "idle",
    authEnabled: null,
    sameTokenAttempts: 0,
    snapshot: IDLE_SNAPSHOT,
  };
}

function onBrokerConnected(url: string) {
  const state = runtime.get(url);
  // Duplicate/replayed "connected" (ReplaySubject) while already handling it.
  if (state && (state.phase === "authenticating" || state.phase === "ready")) return;

  clearTimers(url);
  setPhase(url, "connecting", { authEnabled: null, username: undefined, expiresAt: undefined, error: undefined });

  // No keycloak configured on the client: the server cannot demand a token we
  // could never produce, so the open socket is usable as-is.
  if (!hasKeycloakConfig()) {
    setPhase(url, "ready", { authEnabled: false });
    return;
  }

  // Otherwise wait briefly for the anonymous `welcome` (sent by servers with
  // auth disabled). Auth-enabled servers stay silent until we authenticate.
  graceTimers.set(
    url,
    window.setTimeout(() => {
      graceTimers.delete(url);
      const fresh = runtime.get(url);
      if (!fresh || fresh.phase !== "connecting") return;
      const token = keycloakClient.token ?? null;
      if (typeof token === "string" && token.length > 0) {
        performAuthenticate(url, token);
      } else {
        setPhase(url, "auth_error", {
          authEnabled: true,
          error: authError(
            "authentication_required",
            "This server requires sign-in. Please sign in to connect.",
            true
          ),
        });
      }
    }, CONNECTED_GRACE_MS)
  );
}

function onBrokerClosed(url: string) {
  clearTimers(url);
  const state = runtime.get(url);
  // An intentional reconnect initiated by us (identity change) - keep the
  // auth_error visible until the new socket arrives.
  if (reconnectAfterClose.has(url)) {
    reconnectAfterClose.delete(url);
    return;
  }
  setPhase(url, "idle", {
    authEnabled: state?.authEnabled ?? null,
    username: undefined,
    expiresAt: undefined,
    error: undefined,
  });
}

function onBrokerError(url: string) {
  clearTimers(url);
  const state = runtime.get(url);
  if (state?.phase === "ready" || state?.phase === "idle") return;
  setPhase(url, "auth_error", {
    error: authError("unknown", "WebSocket error.", false),
  });
}

function onServerFrame(url: string, frame: BrokerFrame) {
  const state = runtime.get(url);
  if (!state) return;

  if (frame.event === "authenticated") {
    clearTimers(url);
    const payload = frame.payload ?? {};
    setPhase(url, "ready", {
      authEnabled: true,
      username: typeof payload.username === "string" ? payload.username : state.username,
      expiresAt: typeof payload.expiresAt === "number" ? payload.expiresAt : state.expiresAt,
      error: undefined,
    });
    return;
  }

  if (frame.event === "authentication_error") {
    clearTimers(url);
    const payload = frame.payload ?? {};
    const code = typeof payload.code === "string" ? payload.code : "unknown";
    const retryable = payload.retryable === true;
    const error = authError(code, "Authentication failed", retryable);
    setPhase(url, "auth_error", { authEnabled: true, error });

    // identity_change_not_allowed: server keeps the old identity and the old
    // token on the wire; force a fresh connection with the new token.
    if (code === "identity_change_not_allowed") {
      reconnectAfterClose.add(url);
      try {
        brokerManagerGet().disconnectWsByUrl(url);
      } catch {
        reconnectAfterClose.delete(url);
      }
      window.setTimeout(() => {
        brokerManagerGet().getBrokerByUrl(url, true);
      }, 300);
    }
    return;
  }

  // An anonymous server proves itself by welcoming us right after the socket
  // opens (auth-enabled servers stay silent until authenticated, and only then
  // send welcome/heartbeats). This applies both while we are still in the
  // grace period (connecting) and while awaiting the authenticated ack - an
  // auth-enabled server never sends these before `authenticated`, so receiving
  // one means the server ignored our authenticate frame (auth disabled).
  // A late welcome also overrides a guessed "authentication_required" from the
  // grace timer (slow anonymous server with keycloak configured, no token).
  if (
    state.phase !== "ready" &&
    typeof frame.event === "string" &&
    ANONYMOUS_EVENTS.has(frame.event)
  ) {
    clearTimers(url);
    setPhase(url, "ready", { authEnabled: false });
  }
}

// ---------------------------------------------------------------------------
// Broker subject feed
// ---------------------------------------------------------------------------

function handleBrokerFrame(raw: unknown) {
  const frame = parseFrame(raw);
  if (!frame) return;

  if (frame._brokerEvent === true) {
    const url = frame.url;
    if (!url || (activeUrl !== null && activeUrl !== url)) return;
    if (frame.type === "connected") onBrokerConnected(url);
    else if (frame.type === "closed") onBrokerClosed(url);
    else if (frame.type === "error") onBrokerError(url);
    return;
  }

  if (activeUrl) {
    onServerFrame(activeUrl, frame);
  }
}

function ensureBrokerSubscription() {
  if (subscribedToBroker) return;
  subscribedToBroker = true;
  brokerManagerGet()
    .getSubject()
    .subscribe({ next: handleBrokerFrame });
}

// ---------------------------------------------------------------------------
// Re-authentication (token refresh / late login / error retry)
// ---------------------------------------------------------------------------

function reauthenticate(wsUrl: string, token: string) {
  const state = runtime.get(wsUrl);
  if (!state) return;
  if (state.phase === "ready" || state.phase === "authenticating") {
    // Same token that already succeeded: nothing to do.
    if (state.phase === "ready" && state.attemptedToken === token) return;
    performAuthenticate(wsUrl, token);
  } else if (state.phase === "auth_error" || state.phase === "idle") {
    const broker = brokerManagerGet().getBrokerByUrl(wsUrl, false);
    if (broker?.ws?.readyState === WebSocket.OPEN) {
      performAuthenticate(wsUrl, token);
    } else {
      runtime.set(wsUrl, { ...(state ?? runtimeState()), phase: "idle", attemptedToken: undefined });
      brokerManagerGet().getBrokerByUrl(wsUrl, true);
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface WsAuthController {
  /**
   * Start managing the given websocket url. Safe to call repeatedly.
   * If the socket is already open the auth flow is kicked off immediately.
   */
  manage(wsUrl: string): WsAuthState;
  /** Stop managing a url (intentional disconnect / cleanup). */
  release(wsUrl: string): void;
  /** Re-run authentication with an explicit token (refresh / late login). */
  reauthenticate(wsUrl: string, token: string): void;
  /** Latest state for a url. */
  getState(wsUrl: string): WsAuthState;
  /** Subscribe to state changes of the managed url. */
  subscribe(listener: WsAuthListener): () => void;
}

export const wsAuthManager: WsAuthController = {
  manage(wsUrl) {
    ensureBrokerSubscription();
    if (activeUrl !== null && activeUrl !== wsUrl) {
      // Only one active server connection at a time in this app; drop the old.
      const previous = activeUrl;
      clearAllTimers(previous);
      runtime.delete(previous);
    }
    activeUrl = wsUrl;
    ensureTokenWatcher();

    if (!runtime.has(wsUrl)) {
      runtime.set(wsUrl, runtimeState());
    }

    // If the broker is already open (e.g. auto-reconnect happened before we
    // subscribed, or ReplaySubject replayed the event) drive the flow now.
    const status = brokerManagerGet().getBrokerStatus(wsUrl);
    const state = runtime.get(wsUrl)!;
    if (state.phase === "idle") {
      if (status.exists && status.connected) {
        onBrokerConnected(wsUrl);
      } else {
        setPhase(wsUrl, "connecting", {});
      }
    }
    return wsAuthManager.getState(wsUrl);
  },

  release(wsUrl) {
    clearAllTimers(wsUrl);
    runtime.delete(wsUrl);
    if (activeUrl === wsUrl) {
      activeUrl = null;
      stopTokenWatcher();
      useConnectionStore.getState().setActiveWsUrl(null);
      useConnectionStore.getState().setWsConnection({
        wsConnected: false,
        wsConnecting: false,
        wsAuthRequired: false,
        wsAuthError: null,
      });
    }
  },

  reauthenticate(wsUrl, token) {
    reauthenticate(wsUrl, token);
  },

  getState(wsUrl) {
    // Returns the cached immutable snapshot - stable reference across calls,
    // which useSyncExternalStore requires (otherwise React loops).
    return runtime.get(wsUrl)?.snapshot ?? IDLE_SNAPSHOT;
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
