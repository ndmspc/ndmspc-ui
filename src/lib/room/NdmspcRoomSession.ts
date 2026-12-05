/**
 * NDMSPC UI — single-room session.
 *
 * Ties an {@link NdmspcWsClient} and a {@link NdmspcMcpClient} into one
 * snapshot store: it owns the websocket connection and, once the connection is
 * ready, lists the room's MCP tools. Framework-agnostic: `getState()` /
 * `subscribe()` for React (via `useNdmspcRoom`) or any other consumer.
 */
import {
  accessDeniedOf,
  clearAccessDenied,
  showAccessDenied,
  USER_NOT_ALLOWED_CODE,
} from "../access/accessDenied";
import { beginActivity } from "../activity";
import type { NdmspcActivityHandle } from "../activity";
import { offerStepOf, openToolStep, runOfferOf } from "../explorer/openToolStep";
import { NdmspcMcpClient } from "../mcp";
import type { NdmspcMcpTool } from "../mcp";
import { notify } from "../notifications";
import { controlToolName, splitToolName } from "../tools";
import {
  CANCELLED_REQUEST_CODE,
  DEFAULT_REQUEST_TIMEOUT_MS,
  NdmspcWsClient,
  NdmspcWsRequestError,
} from "./NdmspcWsClient";
import {
  busyActionsOf,
  clearRoomBusy,
  detailOf,
  publishRoomBusy,
  remoteActivitiesOf,
} from "./busy";
import { publishRoomReadings } from "./readings";
import { failureOf } from "./reply";
import type {
  NdmspcMessageHandler,
  NdmspcServerStats,
  NdmspcWsFrame,
  NdmspcWsState,
} from "./types";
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

/**
 * What a read-only session says beside the tool list. It lists like any other session — listing only
 * reads, and the room admits that for a read-only token — so the hint says what the level means
 * rather than standing in for a list there is none of.
 */
const READ_ONLY_HINT = "Read-only session: you can look at the room, but not change it.";

/**
 * A success notice is only shown when the call actually waited this long. Every websocket call blocks
 * the app (see `activity/`), but a group/session switch or a folder expand answers at once — toasting
 * each of those would be noise. A real run is well past this. Failures always notify.
 */
const NOTIFY_SUCCESS_MIN_MS = 800;

/** One file in a room's working directory. */
export interface NdmspcRoomFile {
  name: string;
  path: string;
  size: number;
  modified: number;
}

/**
 * What `GET /api/files` reports: the files, how much the room holds, and the ceilings its deployment
 * put on it. `0` in either ceiling means unlimited.
 */
export interface NdmspcRoomFiles {
  files: NdmspcRoomFile[];
  usage: { usedBytes: number; files: number };
  limits: { maxFileBytes: number; maxStorageBytes: number };
}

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
   * {@link DEFAULT_REQUEST_TIMEOUT_MS} — an hour — because a reshape, a map or an import over a real tree
   * can take a long time, and the reply arrives when the work is done. An action may also name its own,
   * including `0` for no limit; and Cancel ends the wait whatever it is.
   */
  timeoutMs?: number;
  /** Supplies the `Authorization` header for MCP `POST {api}/mcp`. */
  getAuthHeaders?: () => Record<string, string>;
  /** Extra websocket message handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /** Receives decoded frames after dispatch until a view supplies its own observer. */
  onFrame?: (frame: NdmspcWsFrame, session: NdmspcRoomSession) => void;
  /** How many websocket messages the log keeps (shown in the room's Logs dialog). Defaults to 100. */
  maxLogEntries?: number;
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

/** How one {@link NdmspcRoomSession.invoke} call is made, where the session's own defaults do not fit. */
export interface NdmspcInvokeOptions {
  /**
   * How long to wait for this reply, in milliseconds; `0` or less waits **without limit**. An action that
   * says so is one whose length is not known — an import over a real sparse — and the wait for it must
   * outlast the work rather than the other way around.
   */
  timeoutMs?: number;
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
  /** The connection the sampled stats belong to; a change of it drops them (see `sampleStats`). */
  private lastConnected: boolean | null = null;
  private lastSample: { at: number; system: Record<string, unknown> } | null = null;
  private started = false;
  private unsubscribe: (() => void) | null = null;
  private snapshot: NdmspcRoomSnapshot;
  /** How long an action's reply is waited for; see {@link NdmspcRoomSessionOptions.timeoutMs}. */
  private readonly timeoutMs: number;
  private readonly listeners = new Set<() => void>();
  /**
   * Whether this client follows the room's live updates. Turning it off freezes the views where they are
   * (the snapshot is left as it stands, so a re-render cannot catch up behind the user's back); turning it
   * back on reads the room's current state in one step. Per client, not room-wide.
   */
  private sync = true;
  /** The wait recorded while the connection is being established (see `syncConnectionActivity`). */
  private connectionActivity: NdmspcActivityHandle | null = null;
  /**
   * Whether this room's socket has ever been ready. Until it has, a failed attempt is the room still
   * starting rather than a reconnect of one that was up, so the opening wait stays through the retries.
   */
  private connectionReady = false;
  /**
   * The last connection state the wait was synchronised against (`phase|reconnecting|exhausted`).
   * The socket's log updates notify the same subscribers without changing the connection, and those
   * must not re-open a wait the view just dismissed.
   */
  private lastConnectionState = "";
  /**
   * The ids of the requests this client has sent and the room may still be running. A remote `busy`
   * entry carrying one of them is this client's own work (its `activity` shows it), so it is left out of
   * the broadcast list; an id is dropped once the room stops listing it (see the heartbeat sampling).
   */
  private readonly inFlight = new Set<string>();
  /**
   * The tools whose macro this connection has already asked the room to load (`warm`). A selection is
   * a user moving around a list, so the same tool is passed over again and again; only the first sends
   * a request. Cleared when the connection goes: the room may be a new process after it comes back.
   */
  private readonly warmed = new Set<string>();
  /** The room's `/api` base, for the out-of-band cancel request. */
  private readonly apiUrl: string;
  /** Supplies the `Authorization` header for the cancel request. */
  private readonly getAuthHeaders: () => Record<string, string>;
  private readonly onFrame?: NdmspcRoomSessionOptions["onFrame"];
  private frameObserver?: (frame: NdmspcWsFrame) => void;

  constructor(options: NdmspcRoomSessionOptions) {
    this.autoConnect = options.autoConnect ?? true;
    this.readOnly = options.readOnly ?? false;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.apiUrl = options.apiUrl;
    this.getAuthHeaders = options.getAuthHeaders ?? (() => ({}));
    this.onFrame = options.onFrame;
    this.ws = new NdmspcWsClient({
      wsUrl:
        options.wsUrl || roomWsUrl(options.apiUrl, { room: options.room, token: options.token }),
      getToken: options.getToken,
      handlers: options.handlers,
      ...(options.maxLogEntries === undefined ? {} : { maxLogEntries: options.maxLogEntries }),
    });
    this.mcp = new NdmspcMcpClient({
      baseUrl: options.apiUrl,
      getAuthHeaders: this.getAuthHeaders,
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

  /** Let the selected view observe decoded frames after the room's handlers have run. */
  setFrameObserver = (observer: (frame: NdmspcWsFrame) => void): (() => void) => {
    this.frameObserver = observer;
    return () => {
      if (this.frameObserver === observer) this.frameObserver = undefined;
    };
  };

  /** Close the dialog a tool opened (its submit and its cancel both do). */
  clearDialog = (): void => this.ws.clearDialog();

  /** Forget the websocket message log collected so far (the connection stays up). */
  clearMessages = (): void => this.ws.clearMessages();

  /**
   * Stop waiting on every in-flight request (see {@link NdmspcWsClient.cancelAll}).
   *
   * The room's process is gone, so nothing sent to it can be answered; the callers are released as
   * cancelled and the waits they were showing end with them.
   */
  cancelAll = (): void => this.ws.cancelAll();

  /** Connects the websocket (when `autoConnect`) and starts mirroring state. */
  start = (): void => {
    if (this.started) return;
    this.started = true;
    // Mirror the websocket into the room snapshot: the CPU sample and the tool
    // list are brought up to date first, so one rebuild publishes everything a
    // websocket change implied.
    this.unsubscribe = this.ws.subscribe(() => {
      this.sampleStats();
      this.syncConnectionActivity();
      this.syncTools();
      this.syncAccessDenied();
      this.rebuild();
    });
    this.syncConnectionActivity();
    if (this.autoConnect) this.connect();
  };

  /**
   * Stops mirroring and closes the connection. Reversible: a later `start()`
   * re-subscribes and reconnects (React's StrictMode mount/unmount does both).
   */
  dispose = (): void => {
    this.started = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.connectionActivity?.end();
    this.connectionActivity = null;
    this.ws.dispose();
    this.listed = false;
    this.tools = [];
    this.toolsLoading = false;
    this.toolsError = "";
    this.stats = null;
    this.sampledHeartbeat = null;
    this.lastSample = null;
    this.lastConnected = null;
    this.inFlight.clear();
    // What was warmed belongs to the process that answered; a later connection may be another one.
    this.warmed.clear();
    // Nothing is connected, so no action is the room's to show (the overlay reads this, not the session).
    clearRoomBusy();
  };

  connect = (): void => {
    this.ws.setFrameObserver((frame) => {
      if (this.frameObserver) this.frameObserver(frame);
      else this.onFrame?.(frame, this);
    });
    this.ws.connect();
  };

  disconnect = (): void => {
    // End the wait here as well as on the websocket's own state change: a disconnect while the room
    // is still opening must take the "Room · opening" overlay with it, whether or not this session is
    // still subscribed at that moment.
    this.connectionActivity?.end();
    this.connectionActivity = null;
    clearRoomBusy();
    this.ws.disconnect();
  };

  /** Re-runs the authentication handshake (token refresh / late sign-in). */
  reauthenticate = (token?: string): void => this.ws.reauthenticate(token);

  /** Lists the room's tools now. Listing only reads, so a read-only link does it too. */
  refreshTools = async (): Promise<void> => {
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
   * Asks the room to load the macro behind one tool, without running it (see `ndmspc/warmup`).
   *
   * A tool's macro loads on its first use, so that use pays for the load — which is what a user feels
   * as a slow first Run. Selecting the tool is the moment the room can be told instead: nothing is
   * waiting on the answer, so the cost lands there rather than inside the action.
   *
   * Deliberately not routed through {@link invoke}: nothing the user asked for is happening, so it
   * raises no activity wait and no notice, and it is not retried or reported. A name already warmed on
   * this connection sends nothing, and a failure is swallowed — an older room, or one whose socket is
   * down, simply loads the tool when it is called, as it always did.
   */
  warm = async (name: string): Promise<void> => {
    if (name === "" || this.warmed.has(name) || !this.ws.getState().connected) return;
    this.warmed.add(name);
    // The handler key, which is what the room resolves: the MCP name flattens `/` to `_`, and a key
    // with a subgroup cannot be un-flattened, so the tool's own `action` is read when it published one.
    const tool = this.tools.find((candidate) => candidate.name === name);
    const action = tool?.action ?? name.replace(/_/g, "/");
    const warmup = controlToolName(this.tools, "warmup");
    try {
      await this.ws.request({
        method: "POST",
        path: warmup.replace(/_/g, "/"),
        payload: { action },
      });
    } catch {
      // Best effort: a room that cannot warm loads the tool on its first call instead.
      this.warmed.delete(name);
    }
  };

  /**
   * Invokes a tool over the websocket; resolves with the reply payload.
   *
   * A tool name is a handler key with `/` written as `_`; the `method` the MCP
   * schema adds is the frame's transport verb, not part of the payload.
   *
   * This is the one place every websocket action passes through, so it is where the app-wide wait is
   * recorded: the call registers an {@link beginActivity} (which the overlay renders) and reports the
   * outcome through {@link notify} — the reason a run needs no per-view wiring.
   */
  invoke = async (
    name: string,
    args: Record<string, unknown> = {},
    options: NdmspcInvokeOptions = {},
  ): Promise<unknown> => {
    // A link that may only read sends nothing at all - not from a form, not from a pad click. The room
    // would refuse it (`read_only`), but a refusal that has already been asked for is worse than not
    // asking: what a pad draws is recorded by the room and broadcast to every other client, so a click
    // this link is not entitled to make must never leave this browser.
    // A read-only link, or a guest of the deployment (the server said so on the websocket), may not send
    // what it may not do: the room records and broadcasts a write, so it never leaves this browser.
    if (this.readOnly || this.ws.getState().role === "guest") {
      throw new Error("This session may only read — it cannot change the room.");
    }
    // A client that paused Sync is not following the room, so it does not act on it either: its view and
    // the room have been allowed to diverge, and a write from a stale view is exactly what must not happen.
    if (!this.sync) {
      throw new Error("This client is not synced with the room — turn Sync on to run actions.");
    }
    const { method, ...payload } = args;
    const transport = typeof method === "string" ? method : "POST";
    // The wait reads as what it is about and what is happening to it: a tool's own action under
    // "Tool", the room's own actions (its session, its group) under "Room". The sentence below is then
    // the situation rather than a second telling of the same thing, and it is written for somebody who
    // does not know what the app is doing underneath.
    const { group, action } = splitToolName(name);
    // The tool's full name for a notice: `group/action` (`ngnt/spectra`), so a failure names what
    // failed rather than a bare action that could belong to any tool. A room action has no group and
    // reads as itself.
    const toolName = group === "" ? action : `${group}/${action}`;
    const area = group === "" ? "Room" : "Tool";
    const describe =
      transport === "DELETE"
        ? "Removing this from the room — it can take a while."
        : transport === "PATCH"
          ? "Saving this in the room — it can take a while."
          : "The room is working on this — it can take a while.";
    // The id the request goes out under, so the overlay's Cancel can stop waiting on it.
    let requestId = "";
    const activity = beginActivity({
      label: `${area} · ${action}`,
      detail: detailOf(payload, this.ws.getState().combinations?.roots ?? []),
      describe,
      cancel: () => {
        if (requestId === "") return;
        this.ws.cancel(requestId); // stop waiting at once
        this.cancelRequest(requestId); // and ask the server to stop the action
      },
    });
    const startedAt = Date.now();
    try {
      const reply = await this.ws.request({
        method: transport,
        path: name.replace(/_/g, "/"),
        payload,
        // An action may name its own limit — a run of unknown length asks for none (`timeoutMs: 0`) — and
        // the session's own is what everything else uses.
        timeoutMs: options.timeoutMs ?? this.timeoutMs,
        onRequestId: (id) => {
          requestId = id;
          this.inFlight.add(id);
        },
      });
      // The server reporting that it stopped the action is a cancel, not a failure: raise it as the
      // same `cancelled` error a local cancel uses, so the catch below stays quiet about it.
      if (isCancelledReply(reply.payload)) {
        throw new NdmspcWsRequestError("Cancelled", CANCELLED_REQUEST_CODE);
      }
      // A refusal resolves with the handler's own envelope, so it has to be read to be reported.
      // "Not allowed to enter" is not this call's failure but the deployment's refusal of this user:
      // it covers the app rather than raising a toast about one action (see accessDenied).
      const denied = accessDeniedOf(reply.payload);
      if (denied !== null) {
        showAccessDenied(denied);
      } else {
        const refusal = failureOf(reply.payload);
        if (refusal !== "") {
          notify({ level: "error", title: `${toolName} failed`, description: refusal });
        } else {
          // A run that finished with something to offer — an import, which wrote a file worth opening —
          // says so in a notice the user can act on: what it did, the file it did it to, and the step
          // that opens it. Offered rather than taken, since the room would otherwise move out from under
          // the answer. It waits to be read, a button that disappears not being an offer.
          const offer = runOfferOf(reply.payload, `${toolName} finished`);
          if (offer !== null) {
            const step = offerStepOf(offer);
            notify({
              level: "success",
              title: offer.what,
              ...(offer.file === undefined ? {} : { description: offer.file }),
              action: {
                label: offer.open.label ?? "Open",
                onClick: () => void openToolStep(this, step),
              },
            });
          } else if (transport === "POST" && Date.now() - startedAt >= NOTIFY_SUCCESS_MIN_MS) {
            notify({ level: "success", title: `${toolName} finished` });
          }
        }
      }
      // A run may change which tools the room offers — the ngnt tool hides its spectra step for a tree
      // with no parameters — so a step that changed the combination re-reads the list the client builds
      // its next steps and tours from.
      if (hasCombination(reply.payload)) void this.refreshTools();
      return reply.payload;
    } catch (error) {
      // A cancel is the user's own doing, not a failure: the view that started the run shows it as
      // cancelled and clears its busy state, so no failure notice is raised for it.
      const cancelled =
        error instanceof NdmspcWsRequestError && error.code === CANCELLED_REQUEST_CODE;
      if (!cancelled) {
        notify({ level: "error", title: `${toolName} failed`, description: messageOf(error) });
      }
      throw error;
    } finally {
      activity.end();
    }
  };

  /** Sends a raw websocket frame (for advanced use). */
  send = (frame: Record<string, unknown>): boolean => this.ws.send(frame);

  /**
   * Lists the files in the room's working directory — what a browser brought in, and what the room
   * made. Ephemeral, like the uploads. Also reports how much the room holds and the ceilings its
   * deployment set, so a caller can refuse an upload that would not fit before it starts one.
   */
  files = async (): Promise<NdmspcRoomFiles> => {
    const response = await fetch(apiEndpoint(this.apiUrl, "/files"), {
      headers: this.getAuthHeaders(),
    });
    if (!response.ok) throw new Error(`listing failed (${response.status})`);
    const body = (await response.json()) as Record<string, unknown>;
    const files: NdmspcRoomFile[] = [];
    for (const entry of Array.isArray(body["files"]) ? body["files"] : []) {
      const record = entry as Record<string, unknown>;
      files.push({
        name: typeof record["name"] === "string" ? record["name"] : "",
        path: typeof record["path"] === "string" ? record["path"] : "",
        size: typeof record["size"] === "number" ? record["size"] : 0,
        modified: typeof record["modified"] === "number" ? record["modified"] : 0,
      });
    }
    const usage = (body["usage"] ?? {}) as Record<string, unknown>;
    const limits = (body["limits"] ?? {}) as Record<string, unknown>;
    return {
      files,
      usage: {
        usedBytes: typeof usage["usedBytes"] === "number" ? usage["usedBytes"] : 0,
        files: typeof usage["files"] === "number" ? usage["files"] : files.length,
      },
      limits: {
        maxFileBytes: typeof limits["maxFileBytes"] === "number" ? limits["maxFileBytes"] : 0,
        maxStorageBytes:
          typeof limits["maxStorageBytes"] === "number" ? limits["maxStorageBytes"] : 0,
      },
    };
  };

  /**
   * Asks the server to stop the action registered under a request id.
   *
   * Out of band, over HTTP. The action runs on the server's worker, but ROOT delivers a websocket
   * connection's next frame only after the previous request has been answered — so a cancel on the
   * socket arrives too late. `POST {api}/cancel` is handled inline on the server's request thread,
   * which is free while the action runs, so it reaches the action mid-run. Best effort: the caller's
   * wait is already released by {@link NdmspcWsClient.cancel}.
   */
  cancelRequest = (requestId: string): void => {
    if (requestId === "") return;
    void fetch(cancelUrl(this.apiUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
      body: JSON.stringify({ requestId }),
    }).catch(() => {
      // Best effort: the caller has already stopped waiting.
    });
  };

  /**
   * Uploads a file into the room, chunk by chunk, and resolves with the name it is stored under.
   *
   * The file lands in the room's working directory. It is **ephemeral**: the room scales to zero and
   * the file is gone — a file that must last is opened by URL instead. Chunked because ROOT does not
   * expose its request-size limit; `XMLHttpRequest` is used because `fetch` cannot report progress.
   *
   * A name the room already holds is refused (`force` re-uploads over it); the rejection carries
   * `name === "UploadNameExistsError"` so a caller can offer to overwrite or rename. `options.name`
   * uploads under another name. Aborting (`options.signal`) stops the transfer and rejects with
   * `name === "AbortError"`. A room limit the server refuses (over the per-file cap, or over its
   * storage) rejects with the server's own `code` (`file_too_large`, `quota_exceeded`) and message.
   */
  upload = (
    file: File,
    options?: {
      name?: string;
      force?: boolean;
      /** Called with the bytes moved and the total, as the transfer goes. */
      onProgress?: (loaded: number, total: number) => void;
      /** Aborting stops the transfer; the rejection carries `name === "AbortError"`. */
      signal?: AbortSignal;
    },
  ): Promise<{ name: string; path: string; bytes: number }> =>
    new Promise((resolve, reject) => {
      const chunkSize = 8 * 1024 * 1024;
      const name = safeUploadName(options?.name ?? file.name);
      let aborted = false;
      let current: XMLHttpRequest | null = null;

      if (options?.signal?.aborted === true) {
        reject(namedError("AbortError", "upload cancelled"));
        return;
      }
      options?.signal?.addEventListener(
        "abort",
        () => {
          aborted = true;
          current?.abort();
          reject(namedError("AbortError", "upload cancelled"));
        },
        { once: true },
      );

      const post = (offset: number): void => {
        if (aborted) return;
        const last = offset + chunkSize >= file.size;
        const xhr = new XMLHttpRequest();
        current = xhr;
        xhr.open(
          "POST",
          apiEndpoint(this.apiUrl, "/upload", {
            name,
            offset: String(offset),
            last: last ? "1" : "0",
            ...(options?.force === true ? { force: "1" } : {}),
          }),
        );
        for (const [header, value] of Object.entries(this.getAuthHeaders())) {
          xhr.setRequestHeader(header, value);
        }
        if (options?.onProgress !== undefined && file.size > 0) {
          xhr.upload.onprogress = (event) => {
            options.onProgress?.(offset + event.loaded, file.size);
          };
        }
        xhr.onload = () => {
          if (aborted) return;
          if (xhr.status < 200 || xhr.status >= 300) {
            reject(new Error(`upload failed (${xhr.status})`));
            return;
          }
          if (isUploadExists(xhr.responseText)) {
            reject(
              namedError("UploadNameExistsError", `the room already has a file named ${name}`),
            );
            return;
          }
          const refusal = uploadError(xhr.responseText);
          if (refusal !== null) {
            reject(refusal);
            return;
          }
          if (last) {
            options?.onProgress?.(file.size, file.size);
            resolve(uploadResult(xhr.responseText, name));
          } else {
            post(offset + chunkSize);
          }
        };
        xhr.onerror = () => {
          if (!aborted) reject(new Error("upload failed"));
        };
        xhr.send(file.slice(offset, offset + chunkSize));
      };
      post(0);
    });

  /** Removes one of the room's files, freeing its storage against the room's quota. */
  deleteFile = async (name: string): Promise<void> => {
    const response = await fetch(apiEndpoint(this.apiUrl, "/delete"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
      body: JSON.stringify({ name }),
    });
    if (!response.ok) throw new Error(`delete failed (${response.status})`);
    const body = (await response.json()) as Record<string, unknown>;
    if (body["result"] !== "success") {
      const message =
        typeof body["error"] === "string" ? body["error"] : "could not delete the file";
      throw namedError(typeof body["code"] === "string" ? body["code"] : "DeleteError", message);
    }
  };

  /**
   * Downloads one of the room's files to the browser, saving it under its own name.
   *
   * `XMLHttpRequest` rather than a plain link: the room's access token rides in a header, which a
   * link cannot carry, and the transfer reports its bytes as it goes. Aborting (`options.signal`)
   * stops it and rejects with `name === "AbortError"`.
   */
  download = (
    name: string,
    options?: {
      onProgress?: (loaded: number, total: number) => void;
      signal?: AbortSignal;
    },
  ): Promise<{ name: string; bytes: number }> =>
    new Promise((resolve, reject) => {
      if (options?.signal?.aborted === true) {
        reject(namedError("AbortError", "download cancelled"));
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open("GET", apiEndpoint(this.apiUrl, "/download", { name }));
      for (const [header, value] of Object.entries(this.getAuthHeaders())) {
        xhr.setRequestHeader(header, value);
      }
      xhr.responseType = "blob";
      if (options?.onProgress !== undefined) {
        xhr.onprogress = (event) => {
          options.onProgress?.(event.loaded, event.lengthComputable ? event.total : 0);
        };
      }
      options?.signal?.addEventListener(
        "abort",
        () => {
          xhr.abort();
          reject(namedError("AbortError", "download cancelled"));
        },
        { once: true },
      );
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new Error(`download failed (${xhr.status})`));
          return;
        }
        const blob = xhr.response as Blob;
        // A refusal (the file is gone) arrives as JSON, not as the file itself.
        if ((xhr.getResponseHeader("Content-Type") ?? "").includes("application/json")) {
          const reader = new FileReader();
          reader.onload = () => reject(downloadError(String(reader.result ?? "")));
          reader.onerror = () => reject(new Error("download failed"));
          reader.readAsText(blob);
          return;
        }
        saveBlob(blob, name);
        resolve({ name, bytes: blob.size });
      };
      xhr.onerror = () => reject(new Error("download failed"));
      xhr.send();
    });

  /**
   * Records the connection itself as a wait while the socket is opening or authenticating, so the
   * app-wide overlay covers loading a room the same way it covers a run.
   *
   * A room scaled to zero takes seconds to answer, and its ingress refuses the socket until the pod
   * is up: the client backs off and asks again. That refused first socket is still the room starting,
   * so the wait stays through those retries until the connection is ready. It ends when authentication
   * needs the user, when the client gives up retrying, or when the view disconnects.
   *
   * A **reconnect** of a room that was already up never raises it: the platform or the network took
   * the socket, the client is bringing it back, and the row's status chip already says "reconnecting".
   */
  private syncConnectionActivity(): void {
    const state = this.ws.getState();
    const phase = state.phase;
    const connectionState = `${phase}|${String(state.reconnecting)}|${String(state.reconnectExhausted)}`;
    if (connectionState === this.lastConnectionState) return;
    this.lastConnectionState = connectionState;
    if (phase === "ready") this.connectionReady = true;
    // Only the first connection is a wait worth showing. Once the room has answered, a loss is a
    // reconnect: blocking the page for it covered the room's own content on every routine close.
    const opening = !this.connectionReady;
    // A socket the client is retrying after a failed first attempt is still that same wait - not the
    // reconnect of a room that was up. `connectionActivity` says the wait is already on screen.
    const retrying =
      opening &&
      this.connectionActivity !== null &&
      phase !== "auth_error" &&
      !state.reconnectExhausted;
    const connecting = phase === "connecting" || phase === "authenticating";
    const busy = opening && ((connecting && !state.reconnecting) || retrying);
    if (!busy) {
      this.connectionActivity?.end();
      this.connectionActivity = null;
      return;
    }
    // What it is about, then what is happening: the same shape every other wait uses, and no sentence
    // that repeats the title. Plain words, too - somebody waiting for a room has no reason to know what
    // a pod is or why a room that nobody used has to start before it can answer. The socket is opened
    // before the sign-in is sent, so the same wait moves from opening to signing in rather than
    // becoming a second one.
    const signingIn = phase === "authenticating";
    const label = signingIn ? "Room · signing in" : "Room · opening";
    const describe = signingIn
      ? "Checking who you are before the room opens."
      : state.reconnecting
        ? "This room is starting — reconnecting while it comes up."
        : "This room is starting — this can take a moment.";
    if (this.connectionActivity === null) {
      // Cancellable: a room that has scaled to zero takes seconds to answer, and waiting for it is the
      // user's own doing, so the wait offers a way out (see `cancelConnection`).
      this.connectionActivity = beginActivity({
        label,
        describe,
        cancel: () => this.cancelConnection(),
      });
    } else {
      this.connectionActivity.update({ label, describe });
    }
  }

  /**
   * Ends the wait for a room that is still opening: the connection is dropped, so the overlay goes and
   * the room's view is left disconnected — Connect, or Back, is the way on from there.
   *
   * Nothing is asked of the server. A room's pod starts because the connection arrived, and there is no
   * request of ours to withdraw; the router's own creation is a different thing, and closing the room
   * is what cancels that. A deliberate disconnect is also what keeps the client from reconnecting to
   * the room it was told to stop waiting for.
   */
  private cancelConnection(): void {
    this.disconnect();
  }

  /**
   * Raises the app-wide "access denied" screen when the server refused this user on the websocket
   * (a deployment that keeps an allowed-user list), and clears it once a connection is served again.
   *
   * The message is the deployment's own, carried by the refusal frame; the store dedupes it, so this
   * is safe to call on every websocket change.
   */
  private syncAccessDenied(): void {
    const state = this.ws.getState();
    if (state.phase === "ready") {
      clearAccessDenied();
      return;
    }
    if (
      state.phase === "auth_error" &&
      state.error !== null &&
      state.error.code === USER_NOT_ALLOWED_CODE
    ) {
      showAccessDenied(state.error.message);
    }
  }

  /**
   * Lists the tools while the connection is up, and drops them when it is not.
   *
   * The tools came from the connection, and are only invocable over it, so a
   * disconnected room shows none rather than a list it cannot use. A token
   * refresh is not a drop — the client keeps a live socket in `ready`, so the
   * list is not blanked once a minute.
   */
  private syncTools(): void {
    if (this.ws.getState().connected) {
      if (!this.listed) {
        this.listed = true;
        void this.refreshTools();
      }
      return;
    }
    // The next connection starts a fresh CPU sample (a delta over the outage
    // would be meaningless); the last shown stats stay until then.
    this.sampledHeartbeat = null;
    this.lastSample = null;
    // A socket that is being brought back is not a drop: a platform that bounds a request's lifetime
    // closes long-lived sockets routinely and the client reconnects, so the list it had stays on
    // screen and is replaced in place once the connection is up again. Only a connection genuinely
    // gone — a deliberate disconnect, an auth failure, or one that never opened — forgets it.
    if (!connectionDropped(this.ws.getState())) return;
    this.listed = false;
    this.resetTools();
  }

  /** Forgets the listed tools without publishing; the caller rebuilds. */
  private resetTools(): void {
    this.tools = [];
    this.toolsLoading = false;
    this.toolsError = "";
    this.listed = false;
    // Nothing of this connection's is left to have been warmed.
    this.warmed.clear();
  }

  /**
   * Derives CPU usage from the current heartbeat against the previous one.
   *
   * The server reports CPU as cumulative seconds, so a percentage only exists
   * between two samples — the reason this runs here and not in the component.
   */
  private sampleStats(): void {
    const connected = this.ws.getState().connected;
    if (connected !== this.lastConnected) {
      // The readings belong to the connection they were sampled on: a socket that just came up starts
      // from nothing (the CPU rate only exists between two samples), and one that went down takes them
      // with it rather than leaving the last numbers on screen as if the room still reported them.
      this.lastConnected = connected;
      this.stats = null;
      this.sampledHeartbeat = null;
      this.lastSample = null;
      publishRoomReadings({ stats: null, heartbeat: null });
    }
    if (!connected) return;

    const heartbeat = this.ws.getState().heartbeat;
    if (heartbeat === this.sampledHeartbeat) return;
    this.sampledHeartbeat = heartbeat;

    const system = objectOf(heartbeat?.["system"]);
    const now = Date.now();
    // A client that has just connected is handed the reading before this one, so the CPU rate — which
    // only exists between two samples — is on screen at once rather than a whole interval later.
    const previous = this.lastSample ?? previousSampleOf(heartbeat, now);
    this.lastSample = { at: now, system };
    this.stats = previous === null ? null : computeStats(previous, now, system);
    // Publish them for surfaces outside the room view: the wait dialog locks the whole window while a
    // tool runs, so it cannot reach a session's snapshot — and the readings are what one wants to see
    // while something takes a long time.
    publishRoomReadings({ stats: this.stats, heartbeat: heartbeat ?? null });

    // The room's own in-flight actions, for the app-wide overlay: what a viewer that did not start them
    // shows. This client's own requests are left out (its `activity` shows those), and an id the room has
    // stopped listing is dropped - so a job that has just finished never flashes here for a heartbeat.
    const busy = busyActionsOf(heartbeat?.["busy"]);
    const listed = new Set(busy.map((entry) => entry.id));
    for (const id of [...this.inFlight]) {
      if (!listed.has(id)) this.inFlight.delete(id);
    }
    publishRoomBusy(
      remoteActivitiesOf(
        busy,
        this.ws.getState().combinations?.roots ?? [],
        this.inFlight,
        this.readOnly,
        (id) => this.cancelRequest(id),
      ),
    );
  }

  private rebuild(): void {
    // A paused client keeps the snapshot its views are showing — rebuilding it would let a re-render catch
    // up behind the user's back. Nothing is lost: the room's state is read live when Sync comes back on.
    if (!this.sync) return;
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

  /**
   * Follows the room's live updates when on (the default); when off this client freezes at the state it
   * has and runs nothing (see {@link invoke}) until it is turned back on, which re-syncs in one step.
   */
  setSync = (on: boolean): void => {
    if (on === this.sync) return;
    this.sync = on;
    if (on) this.rebuild();
  };

  /** Whether this client is following the room (the Sync checkbox). */
  get syncOn(): boolean {
    return this.sync;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/**
 * Whether a connection that is not ready has genuinely dropped what was read over it.
 *
 * A socket the client is bringing back ({@link NdmspcWsState.reconnecting}) is not a drop: the platform
 * closes long-lived sockets and the client reconnects on its own, so the room's data stays on screen
 * and is replaced in place. A connection that is down with nothing coming back — a deliberate
 * disconnect, an auth failure, or a session that never connected — is a drop.
 */
export function connectionDropped(
  state: Pick<NdmspcWsState, "connected" | "reconnecting">,
): boolean {
  return !state.connected && !state.reconnecting;
}

/**
 * The reading a heartbeat carries as the one before it (`payload.previous`), or null.
 *
 * A client that has just connected has no sample of its own, and a CPU rate only exists between two:
 * the server sends its first frame with the last periodic reading attached, so the rate is on screen
 * from the start rather than one interval later. The gap travels as a duration (`afterMs`) and not as
 * a timestamp, because the browser's clock is not the cluster's — an absolute one would skew every
 * rate computed from it — so the instant this returns is the browser's own, moved back by that gap.
 */
export function previousSampleOf(
  heartbeat: Record<string, unknown> | null,
  nowMs: number,
): { at: number; system: Record<string, unknown> } | null {
  const previous = objectOf(heartbeat?.["previous"]);
  const afterMs = num(previous["afterMs"]);
  const system = objectOf(previous["system"]);
  if (afterMs === null || afterMs <= 0 || Object.keys(system).length === 0) return null;
  return { at: nowMs - afterMs, system };
}

/** Whether a resolved reply is the server saying the action was cancelled. */
function isCancelledReply(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    (payload as Record<string, unknown>)["code"] === "cancelled"
  );
}

/** `{api base}/cancel`, keeping any query the base carries (the room id and the token). */
function cancelUrl(apiUrl: string): string {
  return apiEndpoint(apiUrl, "/cancel");
}

/** `{api base}<suffix>`, keeping the base's own query and adding any extra parameters. */
function apiEndpoint(apiUrl: string, suffix: string, extra?: Record<string, string>): string {
  const [base, query] = apiUrl.split("?", 2);
  const params = new URLSearchParams(query ?? "");
  for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value);
  const search = params.toString();
  return `${(base ?? apiUrl).replace(/\/$/, "")}${suffix}${search === "" ? "" : `?${search}`}`;
}

/** A safe upload name: directories stripped, only conservative characters kept. */
function safeUploadName(raw: string): string {
  const base = raw.replace(/.*[\\/]/, "");
  const clean = base.replace(/[^A-Za-z0-9._-]/g, "_");
  return clean === "" || clean === "." || clean === ".." ? "upload.root" : clean;
}

/** An error carrying a `name`, so callers can branch on it (AbortError, UploadNameExistsError, ...). */
function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/** The server's refusal of an upload, as an error named by its `code` (null when it succeeded). */
function uploadError(responseText: string): Error | null {
  try {
    const parsed = JSON.parse(responseText) as Record<string, unknown>;
    if (parsed["result"] !== "failure") return null;
    const code = typeof parsed["code"] === "string" ? parsed["code"] : "UploadError";
    const message = typeof parsed["error"] === "string" ? parsed["error"] : "upload failed";
    return namedError(code, message);
  } catch {
    return null;
  }
}

/** The server's refusal of a download (a JSON body, in place of the file). */
function downloadError(responseText: string): Error {
  try {
    const parsed = JSON.parse(responseText) as Record<string, unknown>;
    const message = typeof parsed["error"] === "string" ? parsed["error"] : "download failed";
    return namedError(
      typeof parsed["code"] === "string" ? parsed["code"] : "DownloadError",
      message,
    );
  } catch {
    return new Error("download failed");
  }
}

/** Hands a downloaded blob to the browser as a file save. */
function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the save before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Whether an upload reply is the room refusing a name it already holds. */
function isUploadExists(responseText: string): boolean {
  try {
    const parsed = JSON.parse(responseText) as Record<string, unknown>;
    return parsed["code"] === "exists";
  } catch {
    return false;
  }
}

/** The stored file's details from an upload reply (falls back to the name when the body is odd). */
function uploadResult(
  responseText: string,
  name: string,
): { name: string; path: string; bytes: number } {
  try {
    const parsed = JSON.parse(responseText) as Record<string, unknown>;
    return {
      name: typeof parsed["file"] === "string" ? parsed["file"] : name,
      path: typeof parsed["path"] === "string" ? parsed["path"] : name,
      bytes: typeof parsed["bytes"] === "number" ? parsed["bytes"] : 0,
    };
  } catch {
    return { name, path: name, bytes: 0 };
  }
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

/** Whether a reply records a combination — a step that changed the room's combination tree. */
function hasCombination(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const combination = (payload as Record<string, unknown>)["combination"];
  return typeof combination === "object" && combination !== null;
}
