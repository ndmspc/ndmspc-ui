/**
 * NDMSPC UI — single-room session.
 *
 * Ties an {@link NdmspcWsClient} and a {@link NdmspcMcpClient} into one
 * snapshot store: it owns the websocket connection and, once the connection is
 * ready, lists the room's MCP tools. Framework-agnostic: `getState()` /
 * `subscribe()` for React (via `useNdmspcRoom`) or any other consumer.
 */
import { NdmspcMcpClient } from "../mcp";
import type { NdmspcMcpTool } from "../mcp";
import { DEFAULT_REQUEST_TIMEOUT_MS, NdmspcWsClient } from "./NdmspcWsClient";
import type { NdmspcMessageHandler, NdmspcServerStats, NdmspcWsState } from "./types";
import { roomWsUrl } from "./url";

/** The room's websocket state, plus its tool list and server stats. */
export interface NdmspcRoomSnapshot extends NdmspcWsState {
  /** Tools listed from the room's MCP endpoint. */
  tools: NdmspcMcpTool[];
  /** Whether a `tools/list` request is in flight. */
  toolsLoading: boolean;
  /** Last `tools/list` failure; empty when none. */
  toolsError: string;
  /** Server resource usage from the last two heartbeats (null until known). */
  stats: NdmspcServerStats | null;
  /**
   * Why there is no tool list to show, when the reason is the session itself (a
   * read-only link); empty when the list is what the room reported.
   */
  toolsHint: string;
}

/** What a read-only session says where a tool list would be. */
const READ_ONLY_HINT = "Read-only session: this link cannot list the room's tools.";

/** Options for {@link NdmspcRoomSession}. */
export interface NdmspcRoomSessionOptions {
  /** Room API base URL, e.g. `http://localhost:8080/api`. */
  apiUrl: string;
  /** Explicit websocket URL; derived from `apiUrl` when omitted. */
  wsUrl?: string;
  /** Room id (`?room=<id>`), for a server fronted by the router. */
  room?: string;
  /** Room access token (`?token=<hex>`), for a room that enforces one. */
  token?: string;
  /** Bearer token for the `authenticate` frame; empty for an anonymous server. */
  getToken?: () => string | null;
  /**
   * How long to wait for a tool call's reply, in milliseconds. Defaults to
   * {@link DEFAULT_REQUEST_TIMEOUT_MS} — five minutes — because a reshape over a real tree can take
   * minutes, and the reply arrives when the work is done.
   */
  timeoutMs?: number;
  /** Supplies the `Authorization` header for MCP `POST {api}/mcp`. */
  getAuthHeaders?: () => Record<string, string>;
  /** Extra websocket message handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /** Whether to connect on `start()`. Defaults to `true`. */
  autoConnect?: boolean;
  /** `fetch` implementation for the MCP client; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /**
   * Whether the link this session was opened with may only read (a room's
   * read-only token).
   *
   * Such a link cannot list the room's tools: `tools/list` reaches the room over
   * `POST /api/mcp`, and a read-only token is refused every non-GET — the room is
   * right to refuse it, and the browser turns the refused cross-origin answer into
   * a network error. A read-only session therefore lists nothing and says so,
   * rather than asking for what it may not have. Invoking still goes over the
   * websocket, where the room answers `read_only` in its reply.
   */
  readOnly?: boolean;
}

export class NdmspcRoomSession {
  private readonly ws: NdmspcWsClient;
  private readonly mcp: NdmspcMcpClient;
  private readonly autoConnect: boolean;
  private readonly readOnly: boolean;
  private tools: NdmspcMcpTool[] = [];
  private toolsLoading = false;
  private toolsError = "";
  /** Whether the tools were listed for the current connection. */
  private listed = false;
  private stats: NdmspcServerStats | null = null;
  /** Last heartbeat the stats were sampled from, and the sample before it. */
  private sampledHeartbeat: Record<string, unknown> | null = null;
  private lastSample: { at: number; system: Record<string, unknown> } | null = null;
  private started = false;
  private unsubscribe: (() => void) | null = null;
  private snapshot: NdmspcRoomSnapshot;
  /** How long an action's reply is waited for; see {@link NdmspcRoomSessionOptions.timeoutMs}. */
  private readonly timeoutMs: number;
  private readonly listeners = new Set<() => void>();

  constructor(options: NdmspcRoomSessionOptions) {
    this.autoConnect = options.autoConnect ?? true;
    this.readOnly = options.readOnly ?? false;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.ws = new NdmspcWsClient({
      wsUrl:
        options.wsUrl || roomWsUrl(options.apiUrl, { room: options.room, token: options.token }),
      getToken: options.getToken,
      handlers: options.handlers,
    });
    this.mcp = new NdmspcMcpClient({
      baseUrl: options.apiUrl,
      getAuthHeaders: options.getAuthHeaders,
      fetchImpl: options.fetchImpl,
      // The same limit as the websocket path, so a slow action behaves the same whichever way it is run.
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
    this.snapshot = Object.freeze({
      ...this.ws.getState(),
      tools: [],
      toolsLoading: false,
      toolsError: "",
      stats: null,
      toolsHint: this.readOnly ? READ_ONLY_HINT : "",
    });
  }

  /** The websocket URL in use (for display). */
  get wsUrl(): string {
    return this.ws.url;
  }

  /** The MCP endpoint in use (for display). */
  get mcpUrl(): string {
    return this.mcp.url;
  }

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcRoomSnapshot => this.snapshot;

  /** Subscribes to state changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Replaces the token provider, e.g. when the signed-in user changes. */
  setTokenProvider = (provider: (() => string | null) | undefined): void => {
    this.ws.setTokenProvider(provider);
  };

  /** Replaces the MCP auth-header provider. */
  setAuthHeadersProvider = (provider: (() => Record<string, string>) | undefined): void => {
    this.mcp.setAuthHeadersProvider(provider);
  };

  /** Replaces the caller-supplied websocket handlers (built-ins always follow). */
  setHandlers = (handlers: NdmspcMessageHandler[] | undefined): void => {
    this.ws.setHandlers(handlers);
  };

  /**
   * Add a handler ahead of the session's own, and keep it across {@link setHandlers} calls.
   *
   * A handler that can see a frame the session already reads (an `ngnt` frame, say) declares itself
   * observing (`observe: true`), so it watches the frame without hiding the handler that owns it.
   *
   * @param handler The handler to add.
   * @returns A call that removes it again.
   */
  addHandler = (handler: NdmspcMessageHandler): (() => void) => this.ws.addHandler(handler);

  /** Connects the websocket (when `autoConnect`) and starts mirroring state. */
  start = (): void => {
    if (this.started) return;
    this.started = true;
    // Mirror the websocket into the room snapshot: the CPU sample and the tool
    // list are brought up to date first, so one rebuild publishes everything a
    // websocket change implied.
    this.unsubscribe = this.ws.subscribe(() => {
      this.sampleStats();
      this.syncTools();
      this.rebuild();
    });
    if (this.autoConnect) this.ws.connect();
  };

  /**
   * Stops mirroring and closes the connection. Reversible: a later `start()`
   * re-subscribes and reconnects (React's StrictMode mount/unmount does both).
   */
  dispose = (): void => {
    this.started = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.ws.dispose();
    this.listed = false;
    this.tools = [];
    this.toolsLoading = false;
    this.toolsError = "";
    this.stats = null;
    this.sampledHeartbeat = null;
    this.lastSample = null;
  };

  connect = (): void => this.ws.connect();

  disconnect = (): void => this.ws.disconnect();

  /** Re-runs the authentication handshake (token refresh / late sign-in). */
  reauthenticate = (token?: string): void => this.ws.reauthenticate(token);

  /** Lists the room's tools now (nothing over a link that may not write). */
  refreshTools = async (): Promise<void> => {
    if (this.readOnly) return;
    this.toolsLoading = true;
    this.rebuild();
    try {
      this.tools = await this.mcp.tools();
      this.toolsError = "";
    } catch (error) {
      this.toolsError = messageOf(error);
    } finally {
      this.toolsLoading = false;
      this.rebuild();
    }
  };

  /**
   * Invokes a tool over the websocket; resolves with the reply payload.
   *
   * A tool name is a handler key with `/` written as `_`; the `method` the MCP
   * schema adds is the frame's transport verb, not part of the payload.
   */
  invoke = async (name: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    const { method, ...payload } = args;
    const reply = await this.ws.request({
      method: typeof method === "string" ? method : "POST",
      path: name.replace(/_/g, "/"),
      payload,
      timeoutMs: this.timeoutMs,
    });
    return reply.payload;
  };

  /** Sends a raw websocket frame (for advanced use). */
  send = (frame: Record<string, unknown>): boolean => this.ws.send(frame);

  /**
   * Lists the tools while the connection is up, and drops them when it is not.
   *
   * The tools came from the connection, and are only invocable over it, so a
   * disconnected room shows none rather than a list it cannot use. A token
   * refresh is not a drop — the client keeps a live socket in `ready`, so the
   * list is not blanked once a minute.
   */
  private syncTools(): void {
    // A read-only link is never asked: listing it is a write request (see
    // `readOnly`), and the hint stands in for the list it cannot have.
    if (this.readOnly) return;
    if (this.ws.getState().connected) {
      if (!this.listed) {
        this.listed = true;
        void this.refreshTools();
      }
      return;
    }
    this.listed = false;
    this.resetTools();
    // The next connection starts a fresh CPU sample (a delta over the outage
    // would be meaningless); the last shown stats stay until then.
    this.sampledHeartbeat = null;
    this.lastSample = null;
  }

  /** Forgets the listed tools without publishing; the caller rebuilds. */
  private resetTools(): void {
    this.tools = [];
    this.toolsLoading = false;
    this.toolsError = "";
    this.listed = false;
  }

  /**
   * Derives CPU usage from the current heartbeat against the previous one.
   *
   * The server reports CPU as cumulative seconds, so a percentage only exists
   * between two samples — the reason this runs here and not in the component.
   */
  private sampleStats(): void {
    const heartbeat = this.ws.getState().heartbeat;
    if (heartbeat === this.sampledHeartbeat) return;
    this.sampledHeartbeat = heartbeat;

    const system = objectOf(heartbeat?.["system"]);
    const now = Date.now();
    const previous = this.lastSample;
    this.lastSample = { at: now, system };
    this.stats = previous === null ? null : computeStats(previous, now, system);
  }

  private rebuild(): void {
    this.snapshot = Object.freeze({
      ...this.ws.getState(),
      tools: this.tools,
      toolsLoading: this.toolsLoading,
      toolsError: this.toolsError,
      stats: this.stats,
      toolsHint: this.readOnly ? READ_ONLY_HINT : "",
    });
    for (const listener of this.listeners) listener();
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** CPU percentages and cores-in-use, from two successive `system` blocks. */
function computeStats(
  previous: { at: number; system: Record<string, unknown> },
  now: number,
  system: Record<string, unknown>,
): NdmspcServerStats | null {
  const total = num(system["cpu_total"]);
  const user = num(system["cpu_user"]);
  const sys = num(system["cpu_sys"]);
  const prevTotal = num(previous.system["cpu_total"]);
  const prevUser = num(previous.system["cpu_user"]);
  const prevSys = num(previous.system["cpu_sys"]);
  if (
    total === null ||
    user === null ||
    sys === null ||
    prevTotal === null ||
    prevUser === null ||
    prevSys === null
  ) {
    return null;
  }

  let dtMs = now - previous.at;
  if (dtMs <= 0) dtMs = 1000;
  const dt = dtMs / 1000;

  const reported = num(system["cpu_count"]);
  const browser = globalThis.navigator?.hardwareConcurrency;
  const numCpus = reported !== null && reported > 0 ? reported : (browser ?? 1);

  const deltaTotal = total - prevTotal;
  const percent = (delta: number): number =>
    delta > 0 ? Math.min((delta / dt / numCpus) * 100, 100) : 0;
  const coresUsed = deltaTotal > 0 ? deltaTotal / dt : 0;

  return {
    numCpus,
    coresUsed: `${Math.min(coresUsed, numCpus).toFixed(1)}/${numCpus}`,
    cpuTotal: `${percent(deltaTotal).toFixed(1)}%`,
    cpuUser: `${percent(user - prevUser).toFixed(1)}%`,
    cpuSys: `${percent(sys - prevSys).toFixed(1)}%`,
    dtMs,
  };
}
