/**
 * NDMSPC UI — room router client.
 *
 * Transport only: the room actions over the router's MCP endpoint
 * (`POST {base}/api/mcp`), the same JSON-RPC 2.0 `tools/call` protocol
 * `ndmspc-room-tui` uses. Every handler answers `{"result", "payload" | "error"}`
 * inside the MCP result; this client unwraps it and throws
 * {@link NdmspcRoomError} for a failure, so callers work with payloads.
 */
import type {
  NdmspcProfileFit,
  NdmspcProfileFits,
  NdmspcResourceAmounts,
  NdmspcResourceSide,
  NdmspcRoomAccess,
  NdmspcRoomBackup,
  NdmspcRoomBackupEntry,
  NdmspcRoomCapacity,
  NdmspcRoomClientOptions,
  NdmspcRoomClose,
  NdmspcRoomConfig,
  NdmspcRoomConfigStep,
  NdmspcRoomImportResult,
  NdmspcRoomImportSkip,
  NdmspcRoomInfo,
  NdmspcRoomLastError,
  NdmspcRoomList,
  NdmspcRoomOpen,
  NdmspcRoomPhase,
  NdmspcRoomProfile,
  NdmspcRoomResources,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomState,
  NdmspcRoomStatus,
  NdmspcRoomUpgrade,
  NdmspcStatsRange,
  NdmspcStatsScope,
  NdmspcStatsSummary,
  NdmspcStatsUser,
} from "./types";
import { roomBaseUrl, roomMcpEndpoint } from "./url";

/** MCP protocol version advertised in the `initialize` handshake. */
const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_NAME = "ndmspc-ui";
/**
 * This build's version, as the usage statistics record it. The release pipeline stamps
 * `VITE_APP_VERSION`; a dev build says `0.0.0`.
 */
const CLIENT_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? "0.0.0";
/**
 * How long a room call may take. Five minutes: opening a room starts a pod and waits for it, which is
 * measured in minutes, not seconds.
 */
const DEFAULT_TIMEOUT_MS = 300_000;

/**
 * How long the MCP handshake may take. A handshake is a single cheap round-trip, so a pending one is a
 * dead connection (the router rolled, or a socket went away) - not slow work. Bounding it lets the next
 * call open a fresh connection instead of waiting out the five-minute call budget.
 */
const INITIALIZE_TIMEOUT_MS = 3_000;

/** A room router error: a handler failure, an authentication rejection or a transport problem. */
export class NdmspcRoomError extends Error {
  /** Router error code, when one was reported (`no_capacity`, `token_expired`, …). */
  readonly code: string;
  /** HTTP status, when the failure came with one. */
  readonly status: number | null;

  constructor(message: string, code = "", status: number | null = null) {
    super(message);
    this.name = "NdmspcRoomError";
    this.code = code;
    this.status = status;
  }

  /** Whether the failure is an authentication rejection worth re-trying with a fresh token. */
  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403 || AUTH_CODES.has(this.code);
  }
}

/** Error codes the ndmspc OIDC authenticator reports. */
const AUTH_CODES = new Set([
  "authentication_required",
  "invalid_authorization_header",
  "invalid_token",
  "token_expired",
  "invalid_issuer",
  "invalid_audience",
  "unsupported_algorithm",
  "unknown_key",
]);

export class NdmspcRoomClient {
  private readonly endpoint: string;
  private readonly apiBase: string;
  private readonly getAuthHeaders: () => Record<string, string>;
  private readonly getOwner: () => string;
  private readonly getOwnerEmail: () => string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly credentials: RequestCredentials;
  private nextId = 1;
  private initializePromise: Promise<void> | null = null;

  constructor(options: NdmspcRoomClientOptions) {
    this.endpoint = roomMcpEndpoint(options.baseUrl);
    this.apiBase = roomBaseUrl(options.baseUrl);
    this.getAuthHeaders = options.getAuthHeaders ?? (() => ({}));
    this.getOwner = options.getOwner ?? (() => "");
    this.getOwnerEmail = options.getOwnerEmail ?? (() => "");
    // Bound, so calling it off the instance does not become an illegal invocation.
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.credentials = options.credentials ?? "same-origin";
  }

  /** The MCP endpoint in use (for display). */
  get url(): string {
    return this.endpoint;
  }

  /**
   * Lists the rooms the router is tracking, with the idle TTL.
   *
   * A plain GET on the router's own action, not an MCP `tools/call`: the list is what a view polls
   * while a room starts, and a GET has no session handshake that can get stuck (and is safe to
   * retry). The handler answers the same envelope the MCP call carries.
   */
  async list(signal?: AbortSignal): Promise<NdmspcRoomList> {
    return this.roomList(await this.requestPayload("ndmspc/room/list", "GET", {}, signal));
  }

  /**
   * Calls one of the router's own room actions and returns its payload.
   *
   * These are plain `/api/ndmspc/room/...` endpoints, not MCP `tools/call`: they answer the same
   * handler envelope, the server injects the verified identity, and there is no MCP session
   * handshake to get stuck on a connection that is gone (the failure an update used to hit).
   */
  private async requestPayload(
    path: string,
    method: "GET" | "POST",
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const forwardAbort = () => controller.abort();
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", forwardAbort, { once: true });
    }
    const owner = this.getOwner();
    const email = this.getOwnerEmail();
    const body = {
      ...args,
      client: CLIENT_NAME,
      client_version: CLIENT_VERSION,
      ...(owner === "" ? {} : { owner }),
      ...(email === "" || email === owner ? {} : { owner_email: email }),
    };
    try {
      const response = await this.fetchImpl(`${this.apiBase}/api/${path}`, {
        method,
        headers: {
          Accept: "application/json",
          ...(method === "GET" ? {} : { "Content-Type": "application/json" }),
          ...this.getAuthHeaders(),
        },
        ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
        credentials: this.credentials,
      });
      if (!response.ok) {
        throw new NdmspcRoomError(
          `The room router answered HTTP ${response.status}`,
          "",
          response.status,
        );
      }
      const json: unknown = await response.json().catch(() => null);
      if (!isRecord(json)) {
        throw new NdmspcRoomError(
          "The room router returned an invalid JSON response",
          "",
          response.status,
        );
      }
      if (isRecord(json["error"])) {
        const error = json["error"];
        throw new NdmspcRoomError(
          asString(error["message"]) || "The room router rejected the request",
          asString(error["code"]),
          response.status,
        );
      }
      if (json["result"] !== "success") {
        throw new NdmspcRoomError(
          asString(json["error"]) || "The room router refused the request",
          asString(json["code"]),
          response.status,
        );
      }
      return asRecord(json["payload"]);
    } catch (error) {
      if (error instanceof NdmspcRoomError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new NdmspcRoomError(`The room router did not answer within ${this.timeoutMs} ms`);
      }
      throw new NdmspcRoomError(
        error instanceof Error ? error.message : "Cannot reach the room router",
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forwardAbort);
    }
  }

  /**
   * Drops the MCP handshake so the next call starts a new one. A handshake pinned to a connection
   * that is gone (the router rolled, a socket died) must not be reused by every later call.
   */
  reset(): void {
    this.initializePromise = null;
  }

  /**
   * The router's usage statistics for a window.
   *
   * Always carries the distinct-user counts for the last day, week and month; `range` picks the
   * window whose breakdown and per-bucket series the answer also reports. `scope` narrows it to the
   * caller (`"me"`) instead of everyone, and `user` names a person instead - an admin's question.
   */
  async stats(
    range: NdmspcStatsRange = "24h",
    scope?: NdmspcStatsScope,
    user?: string,
  ): Promise<NdmspcStatsSummary> {
    const payload = await this.callTool("ndmspc_stats_summary", {
      method: "GET",
      range,
      ...(scope === undefined ? {} : { scope }),
      ...(user === undefined || user === "" ? {} : { user }),
    });
    return toStatsSummary(payload);
  }

  /**
   * The per-user usage breakdown.
   *
   * An admin sees everyone, or one named person with `user`; anyone else may pass `scope: "me"` and
   * get their own row. The router refuses everything else.
   */
  async statsUsers(
    range: NdmspcStatsRange = "24h",
    scope?: NdmspcStatsScope,
    user?: string,
  ): Promise<NdmspcStatsUser[]> {
    const payload = await this.callTool("ndmspc_stats_users", {
      method: "GET",
      range,
      ...(scope === undefined ? {} : { scope }),
      ...(user === undefined || user === "" ? {} : { user }),
    });
    return asArray(payload["users"]).map(toStatsUser);
  }

  /** The raw usage rows for a window as CSV (admins only). */
  async exportStats(range: NdmspcStatsRange, type: "rooms" | "users"): Promise<string> {
    const payload = await this.callTool("ndmspc_stats_export", { method: "GET", range, type });
    return asString(payload["csv"]);
  }

  /**
   * Reports one UI tab's presence: what its session and idle time are measured from.
   *
   * `instance` identifies the tab (it must be stable for that tab's life); the router writes a
   * transition when the state changes and closes a session that stops reporting.
   */
  async presence(state: "visible" | "hidden" | "offline", instance: string): Promise<void> {
    // This action is hidden from MCP discovery, so it is called on its HTTP route rather than through
    // `tools/call`: hidden tools are not resolvable by name through the MCP dispatcher.
    const owner = this.getOwner();
    const email = this.getOwnerEmail();
    const body = {
      state,
      instance,
      client: CLIENT_NAME,
      client_version: CLIENT_VERSION,
      ...(owner === ""
        ? {}
        : { owner, ...(email === "" || email === owner ? {} : { owner_email: email }) }),
    };
    const url = `${this.apiBase}/api/ndmspc/stats/presence`;
    const response = await this.postTo(url, JSON.stringify(body));
    const json: unknown = await response.json().catch(() => null);
    if (!isRecord(json) || json["result"] !== "success") {
      throw new NdmspcRoomError(
        isRecord(json) && typeof json["error"] === "string"
          ? json["error"]
          : "Presence was not recorded",
        isRecord(json) && typeof json["code"] === "string" ? json["code"] : "",
        response.status,
      );
    }
  }

  /**
   * A `room_list` payload in the shape {@link list} returns.
   *
   * The router pushes the same payload down the websocket, and a view has to read a pushed list
   * exactly as it reads an answered one: a field the wire leaves out when it is empty (a failed
   * room's reason, a room's creation phase) is what this fills in, and reading a raw payload
   * instead left those fields `undefined` - which a view testing `error !== ""` reads as a
   * failure, so a room nobody could fault showed as failed until the next poll.
   */
  roomList(payload: Record<string, unknown>): NdmspcRoomList {
    return {
      rooms: asArray(payload["rooms"]).map(toRoomInfo),
      ttl: asNumber(payload["ttl"]),
      // How long a room may wait for resources before the router reports it failed (0 = for ever):
      // absent means the router does not bound it, which a view must not read as "0".
      pendingTtl: payload["pendingTtl"] === undefined ? undefined : asNumber(payload["pendingTtl"]),
      // Which router process answered: a push from a socket left on an older one is not a poll's news.
      instance: asString(payload["instance"]) || undefined,
      // Absent means the router did not say - an older one - which is not the same as "no".
      admin: payload["admin"] === undefined ? undefined : payload["admin"] === true,
      guest: payload["guest"] === undefined ? undefined : payload["guest"] === true,
      // The sizes this deployment offers, when it offers any: what the create dialog lists.
      profiles: toRoomProfiles(payload["profiles"]),
      defaultProfile: asString(payload["defaultProfile"]) || undefined,
      // The tags a room may be rolled onto (`room_upgrade`), and the deployment's current one: what the
      // update dialog offers, and what a view compares a room's own tag against.
      imageTags: asStringArray(payload["imageTags"]),
      currentTag: asString(payload["currentTag"]) || undefined,
      // The image the skeleton names, whole: what a room's own image is compared against, exactly, when
      // the router reports it (a tag alone cannot tell a re-pushed image from the one already running).
      currentImage: asString(payload["currentImage"]) || undefined,
    };
  }

  /**
   * Ensures a room exists and returns the URL that serves it.
   *
   * Defaults to `wait: false`: the router creates the room in the background and
   * answers at once with `state: "preparing"`, so the UI stays responsive and can
   * create several rooms one after another — the same behaviour as the TUI.
   */
  async open(
    room: string,
    options: { wait?: boolean; profile?: string } = {},
  ): Promise<NdmspcRoomOpen> {
    const payload = await this.requestPayload("ndmspc/room/open", "POST", {
      room,
      wait: options.wait ?? false,
      // Only sent when asked for: without it the router keeps the profile the room already has, and
      // a room that has none takes the deployment's default.
      ...(options.profile === undefined || options.profile === ""
        ? {}
        : { profile: options.profile }),
    });
    return toRoomOpen(payload, room);
  }

  /**
   * Rolls a room onto a chosen image tag or a full image reference: a newer one to upgrade, an older
   * one to revert.
   *
   * `tag` is one the deployment offers (see {@link NdmspcRoomList.imageTags}); without it the room is
   * rolled onto the deployment's current tag. `image` is a full reference the room has run before (one
   * of the images {@link NdmspcRoomStatus.versions} reports) and takes precedence over `tag` - the way
   * to roll back to a version the tag list does not reach. The router refuses a room somebody is in with
   * `code: "in_use"` unless `force` is set — rolling replaces the room's revision. Like {@link open},
   * it defaults to `wait: false`: the roll runs in the background and the room reports `preparing`.
   */
  async upgrade(
    room: string,
    options: {
      tag?: string;
      image?: string;
      force?: boolean;
      wait?: boolean;
      autoUpdate?: boolean;
      /** The room's own token, as the link this view was opened on carries it (see `NDMSPC_ROOM_ACCESS`).
       *  Sent so the router can tell the owner's link from a guest's: the role **is** the token's level, and
       *  a read-only one is refused a roll whatever identity is behind the request. */
      token?: string;
    } = {},
  ): Promise<NdmspcRoomUpgrade> {
    const payload = await this.requestPayload("ndmspc/room/upgrade", "POST", {
      room,
      ...(options.token === undefined || options.token === "" ? {} : { token: options.token }),
      // Whether the room follows the deployment from here on, sent with the roll: it is what makes the
      // choice the room's own rather than this browser's (see `NdmspcRoomService.upgrade`).
      ...(options.autoUpdate === undefined ? {} : { autoUpdate: options.autoUpdate }),
      // A full image names the version exactly; send it instead of the tag when given.
      ...(options.image === undefined || options.image === ""
        ? options.tag === undefined || options.tag === ""
          ? {}
          : { tag: options.tag }
        : { image: options.image }),
      ...(options.force === true ? { force: true } : {}),
      wait: options.wait ?? false,
    });
    return toRoomUpgrade(payload, room);
  }

  /**
   * Reports what the cluster has for rooms, what they and everything else reserve, and what is left.
   *
   * These are the scheduler's own numbers, not live usage: what a room's containers request, which is
   * what decides whether the next room can start.
   */
  async capacity(): Promise<NdmspcRoomCapacity> {
    const payload = await this.callTool("ndmspc_room_capacity", { method: "GET" });
    return toCapacity(payload);
  }

  /**
   * The session a room would be restored from: exactly what `room/backup` stores for it - the file,
   * the navigator, the drill-down - or `null` when it has stored none.
   *
   * `room/backup` is the router's reader for that snapshot (its own `room/state` endpoint is internal
   * and not reachable over MCP), so this reads the document the Backup button produces and picks this
   * room out of it: what the pane shows is literally what a backup would write.
   */
  async session(room: string): Promise<unknown | null> {
    const payload = await this.callTool("ndmspc_room_backup", { method: "GET" });
    for (const entry of asArray(payload["rooms"])) {
      const record = asRecord(entry);
      if (asString(record["room"]) !== room) continue;
      const snapshot = record["snapshot"];
      return snapshot === undefined || snapshot === null ? null : snapshot;
    }
    return null; // the router does not track it: there is nothing to restore it from
  }

  /** Reports a room's state, revision and creation phase. */
  async status(room: string): Promise<NdmspcRoomStatus> {
    const payload = await this.callTool("ndmspc_room_status", { method: "GET", room });
    return toRoomStatus(payload, room);
  }

  /** Deletes a room's HTTPRoute and Knative Service. */
  async close(room: string): Promise<NdmspcRoomClose> {
    const payload = await this.callTool("ndmspc_room_close", { method: "DELETE", room });
    return { room: asString(payload["room"]) || room, name: asString(payload["name"]) };
  }

  /**
   * Forgets a room's stored session, so the next time it is entered it starts empty.
   *
   * The room itself is untouched - only the session it would replay as it wakes. When the room is
   * running it is told to forget its session too, so its objects and files go with it; if that could
   * not be done the router answers `success` with a `warning` (and `live: false`), which the caller
   * reports rather than showing a clean clear that did not happen.
   */
  async clearSession(room: string): Promise<{ live?: boolean; warning?: string }> {
    const payload = await this.callTool("ndmspc_room_clear", { method: "DELETE", room });
    const warning = asString(payload["warning"]);
    return {
      ...(typeof payload["live"] === "boolean" ? { live: payload["live"] } : {}),
      ...(warning === "" ? {} : { warning }),
    };
  }

  /**
   * Exports the tracked rooms and their sessions as one document.
   *
   * Naming a room asks for a document holding that room alone. This is a **backup** - it keeps the
   * rooms' links, so restoring it hands the same links back. For one room's configuration, which is
   * what you hand to somebody else, see {@link config}.
   */
  async backup(options: { room?: string } = {}): Promise<NdmspcRoomBackup> {
    const payload = await this.callTool("ndmspc_room_backup", {
      method: "GET",
      ...(options.room === undefined || options.room === "" ? {} : { room: options.room }),
    });
    return toBackup(payload);
  }

  /**
   * Reads one room's configuration: the file it opened, the steps that were run, the size it was
   * created at and what was on screen.
   *
   * It holds nothing about the room itself — no id, no owner, no link — so it is what somebody hands to
   * somebody else, and what {@link importRoom} takes.
   */
  async config(room: string): Promise<NdmspcRoomConfig> {
    const payload = await this.callTool("ndmspc_room_config", { method: "GET", room });
    return toConfig(payload);
  }

  /**
   * Ensures every room named in a backup document and replays its session.
   *
   * `replace` deletes the rooms it names that the router already tracks before restoring them, so the
   * document's session is what they come back holding. Without it a restore is additive: a room that
   * is already in use is left alone (`session: "live"`), and a restore over it changes nothing.
   */
  async restore(
    document: NdmspcRoomBackup | Record<string, unknown>,
    options: { replace?: boolean } = {},
  ): Promise<NdmspcRoomRestoreResult> {
    const payload = await this.callTool("ndmspc_room_restore", {
      method: "POST",
      document,
      // Only sent when asked for: the router is additive unless a caller says otherwise.
      ...(options.replace === true ? { replace: true } : {}),
    });
    return {
      restored: asArray(payload["restored"]).map(toRestoreEntry),
      failed: asArray(payload["failed"]).map(toRestoreEntry),
    };
  }

  /**
   * Puts a configuration into a room.
   *
   * The config is what {@link config} answers - or a document from {@link backup}, one room of it. The
   * room is deleted if the router tracks it and created again carrying that configuration, so what
   * comes back is the configuration and nothing of the one that was there; naming a room the router
   * does not track simply creates it. A setting the deployment cannot apply - a size it does not offer
   * - is refused rather than half-applied.
   */
  async importRoom(
    room: string,
    config: NdmspcRoomConfig | NdmspcRoomBackup | Record<string, unknown>,
    profile?: string,
  ): Promise<NdmspcRoomImportResult> {
    const payload = await this.callTool("ndmspc_room_import", {
      method: "POST",
      room,
      config,
      // Only sent when asked for: the router otherwise takes the config's own size, then the skeleton's.
      ...(profile === undefined || profile === "" ? {} : { profile }),
    });
    return toImportResult(payload, room);
  }

  /** Performs the MCP `initialize` handshake once, before the first `tools/call`. */
  private async ensureInitialized(): Promise<void> {
    if (this.initializePromise === null) {
      this.initializePromise = (async () => {
        // A handshake is one cheap round-trip; a pending one is a dead connection. Bound it, and
        // forget it on failure so the next call starts a new one rather than reusing a rejection.
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), INITIALIZE_TIMEOUT_MS);
        try {
          await this.send(
            "initialize",
            {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: CLIENT_NAME, version: CLIENT_VERSION },
            },
            controller.signal,
          );
        } catch (error) {
          this.initializePromise = null;
          throw error;
        } finally {
          clearTimeout(timer);
        }
      })();
    }
    return this.initializePromise;
  }

  private async callTool(
    name: string,
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    // The caller's own budget covers the handshake too: a list that gives up at its timeout must
    // not still be waiting on a handshake that has none of its own left.
    await abortable(this.ensureInitialized(), signal);
    // Who this view is, when it knows: the router reads it as an asserted owner, and never lets it
    // override an identity it verified itself. Both names go when the view has both, since an admin
    // list may be written in either - the owner is what names the rooms it creates.
    const owner = this.getOwner();
    const email = this.getOwnerEmail();
    // The client and its version travel with every call, so the router's usage statistics can say
    // which UI build asked - including a user who only browses the room list.
    const withClient = { ...args, client: CLIENT_NAME, client_version: CLIENT_VERSION };
    const withOwner =
      owner === ""
        ? withClient
        : {
            ...withClient,
            owner,
            ...(email === "" || email === owner ? {} : { owner_email: email }),
          };
    const result = await this.send("tools/call", { name, arguments: withOwner }, signal);
    const handler = unwrapHandler(result);
    if (result["isError"] === true || handler["result"] === "failure") {
      throw new NdmspcRoomError(
        asString(handler["error"]) || "The room router reported a failure",
        asString(handler["code"]),
      );
    }
    return asRecord(handler["payload"]);
  }

  private async send(
    method: string,
    params: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    const response = await this.post(body, signal);
    const json: unknown = await response.json().catch(() => null);
    if (!isRecord(json)) {
      throw new NdmspcRoomError(
        "The room router returned an invalid JSON response",
        "",
        response.status,
      );
    }
    // An authentication rejection arrives as a top-level `error` object, HTTP 200.
    if (isRecord(json["error"])) {
      const error = json["error"];
      throw new NdmspcRoomError(
        asString(error["message"]) || "The room router rejected the request",
        asString(error["code"]),
        response.status,
      );
    }
    // The router's own `/api` gate answers a flat `{result, code, error}` (not an MCP envelope): a
    // missing/read-only access token, or a user the deployment does not allow in. Read it here so the
    // code (e.g. `user_not_allowed`) reaches the caller instead of being flattened into "unexpected
    // response" - the router's message is what a refused user is shown.
    if (json["result"] === "failure") {
      throw new NdmspcRoomError(
        asString(json["error"]) || "The room router refused the request",
        asString(json["code"]),
        response.status,
      );
    }
    if (!isRecord(json["result"])) {
      throw new NdmspcRoomError(
        "The room router returned an unexpected response",
        "",
        response.status,
      );
    }
    return json["result"];
  }

  private async post(body: string, signal?: AbortSignal): Promise<Response> {
    return this.postTo(this.endpoint, body, signal);
  }

  private async postTo(url: string, body: string, signal?: AbortSignal): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    // A caller may give up sooner than the call budget (the room list does): abort the request with
    // it, so a dead connection is torn down instead of lingering behind a newer attempt.
    const forwardAbort = () => controller.abort();
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", forwardAbort, { once: true });
    }
    try {
      const response = await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
        body,
        signal: controller.signal,
        credentials: this.credentials,
      });
      if (!response.ok) {
        throw new NdmspcRoomError(
          `The room router answered HTTP ${response.status}`,
          "",
          response.status,
        );
      }
      return response;
    } catch (error) {
      if (error instanceof NdmspcRoomError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new NdmspcRoomError(`The room router did not answer within ${this.timeoutMs} ms`);
      }
      throw new NdmspcRoomError(
        error instanceof Error ? error.message : "Cannot reach the room router",
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forwardAbort);
    }
  }
}

/**
 * `task`, or a rejection when `signal` aborts first. The task itself is not cancelled (the request
 * it is waiting on has its own signal); this only stops the caller being held by it.
 */
function abortable<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal === undefined) return task;
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    task.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/** Reads the handler envelope out of an MCP `tools/call` result. */
function unwrapHandler(result: Record<string, unknown>): Record<string, unknown> {
  const structured = result["structuredContent"];
  if (isRecord(structured)) return structured;
  for (const item of asArray(result["content"])) {
    if (!isRecord(item)) continue;
    const text = asString(item["text"]);
    if (text === "") continue;
    try {
      const parsed: unknown = JSON.parse(text);
      if (isRecord(parsed)) return parsed;
    } catch {
      // Not JSON: keep looking at the remaining content items.
    }
  }
  throw new NdmspcRoomError("The room router returned an unexpected response");
}

/**
 * Reads a room's access tokens. Absent (or empty) means the room enforces nothing — an older room,
 * or one created before access existed — and the UI then shows plain URLs.
 */
function toRoomAccess(value: unknown): NdmspcRoomAccess | undefined {
  const object = asRecord(value);
  const rw = asString(object["rw"]);
  const ro = asString(object["ro"]);
  if (rw === "" && ro === "") return undefined;
  return { rw, ro };
}

/** The profiles a `room_list` reported, keeping the resources each one declares. */
function toRoomProfiles(value: unknown): Record<string, NdmspcRoomProfile> | undefined {
  const object = asRecord(value);
  const names = Object.keys(object);
  if (names.length === 0) return undefined;

  const profiles: Record<string, NdmspcRoomProfile> = {};
  for (const name of names) {
    const resources = toRoomResources(asRecord(object[name])["resources"]);
    profiles[name] = resources === undefined ? {} : { resources };
  }
  return profiles;
}

/** The amounts a payload reports, or `undefined` when it reports none. */
function toAmounts(value: unknown): NdmspcResourceAmounts | undefined {
  const object = asRecord(value);
  if (Object.keys(object).length === 0) return undefined;
  return { cpuMillis: asNumber(object["cpuMillis"]), memBytes: asNumber(object["memBytes"]) };
}

/** What the cluster has for rooms, and what they cost - tolerating the parts the router could not read. */
function toCapacity(value: unknown): NdmspcRoomCapacity {
  const object = asRecord(value);
  const capacity: NdmspcRoomCapacity = { complete: object["complete"] === true };

  if (object["nodes"] !== undefined) capacity.nodes = asNumber(object["nodes"]);
  const allocatable = toAmounts(object["allocatable"]);
  if (allocatable !== undefined) capacity.allocatable = allocatable;
  const requests = toAmounts(object["requests"]);
  if (requests !== undefined) capacity.requests = requests;
  const limits = toAmounts(object["limits"]);
  if (limits !== undefined) capacity.limits = limits;
  const free = toAmounts(object["free"]);
  if (free !== undefined) capacity.free = free;

  // The groups carry both sides of what their pods declare; the totals above are the cluster's.
  const other = toSides(object["other"]);
  if (other !== undefined) capacity.other = other;
  const rooms = toSides(object["rooms"]);
  if (rooms !== undefined) {
    capacity.rooms = { ...rooms, count: asNumber(asRecord(object["rooms"])["count"]) };
  }

  const perNode = asArray(object["perNode"]);
  if (perNode.length > 0) {
    capacity.perNode = perNode.map((entry) => {
      const node = asRecord(entry);
      const empty = { cpuMillis: 0, memBytes: 0 };
      return {
        name: asString(node["name"]),
        allocatable: toAmounts(node["allocatable"]) ?? empty,
        requests: toAmounts(node["requests"]) ?? empty,
        free: toAmounts(node["free"]) ?? empty,
      };
    });
  }

  const fits = toFits(object["fits"]);
  if (fits !== undefined) capacity.fits = fits;

  return capacity;
}

/** One fit per profile, as the router reports it. */
function toFitMap(value: unknown): Record<string, NdmspcProfileFit> | undefined {
  const object = asRecord(value);
  const names = Object.keys(object);
  if (names.length === 0) return undefined;

  const fits: Record<string, NdmspcProfileFit> = {};
  for (const name of names) {
    const fit = asRecord(object[name]);
    fits[name] = {
      count: asNumber(fit["count"]),
      limitedBy: fit["limitedBy"] === "memory" ? "memory" : "cpu",
    };
  }
  return fits;
}

/**
 * The fits `room/capacity` reports: how many more rooms of each profile fit. Per side when the router
 * says so (`{requests, limits}`), and — for a router that predates that — one map, which both sides
 * then read rather than the panel going blank.
 */
function toFits(value: unknown): NdmspcProfileFits | undefined {
  const object = asRecord(value);
  if (Object.keys(object).length === 0) return undefined;

  const requests = toFitMap(object["requests"]);
  const limits = toFitMap(object["limits"]);
  if (requests !== undefined || limits !== undefined) return { requests, limits };

  const single = toFitMap(object);
  return single === undefined ? undefined : { requests: single, limits: single };
}

/** The two sides of a group's declaration, or `undefined` when it declared neither. */
function toSides(value: unknown): NdmspcResourceSide | undefined {
  const object = asRecord(value);
  const requests = toAmounts(object["requests"]);
  const limits = toAmounts(object["limits"]);
  if (requests === undefined && limits === undefined) return undefined;
  return {
    ...(requests === undefined ? {} : { requests }),
    ...(limits === undefined ? {} : { limits }),
  };
}

/** Why a room's container last died, or `undefined` for a room that has never died. */
function toRoomLastError(value: unknown): NdmspcRoomLastError | undefined {
  const object = asRecord(value);
  const reason = asString(object["reason"]);
  if (reason === "") return undefined;

  return {
    reason,
    exitCode: asNumber(object["exitCode"]),
    at: asNumber(object["at"]),
    restarts: asNumber(object["restarts"]),
    message: asString(object["message"]),
  };
}

/** The `requests`/`limits` a room's Service declares; `undefined` when it declares none. */
function toRoomResources(value: unknown): NdmspcRoomResources | undefined {
  const object = asRecord(value);
  const requests = toResourceValues(object["requests"]);
  const limits = toResourceValues(object["limits"]);
  if (requests === undefined && limits === undefined) return undefined;

  const resources: NdmspcRoomResources = {};
  if (requests !== undefined) resources.requests = requests;
  if (limits !== undefined) resources.limits = limits;
  return resources;
}

/** One side of a declaration (`requests` or `limits`): what it names, as Kubernetes spells it. */
function toResourceValues(value: unknown): { cpu?: string; memory?: string } | undefined {
  const object = asRecord(value);
  const cpu = asString(object["cpu"]);
  const memory = asString(object["memory"]);
  if (cpu === "" && memory === "") return undefined;
  return { ...(cpu === "" ? {} : { cpu }), ...(memory === "" ? {} : { memory }) };
}

function toRoomInfo(value: unknown): NdmspcRoomInfo {
  const object = asRecord(value);
  const replicas = asNumber(object["replicas"]);
  return {
    name: asString(object["name"]),
    room: asString(object["room"]),
    revision: asString(object["revision"]),
    lastSeen: asNumber(object["lastSeen"]),
    ready: object["ready"] === true,
    replicas,
    active: object["active"] === undefined ? replicas > 0 : object["active"] === true,
    activeSince: asNumber(object["activeSince"]),
    state: asString(object["state"]) as NdmspcRoomState | "",
    preparing: object["preparing"] === true,
    phase: asString(object["phase"]) as NdmspcRoomPhase | "",
    error: asString(object["error"]),
    code: asString(object["code"]),
    // Whether an idle room could be started when the router probed it, and why not: absent means the
    // router did not say (it does not probe every room), which is not the same as "it could not".
    ...(typeof object["wakeable"] === "boolean" ? { wakeable: object["wakeable"] } : {}),
    ...(typeof object["wakeWaiting"] === "boolean" ? { wakeWaiting: object["wakeWaiting"] } : {}),
    wakeError: asString(object["wakeError"]),
    wakeCheckedAt: asNumber(object["wakeCheckedAt"]),
    // When a pending room started waiting for resources: what its age is counted from.
    pendingSince: asNumber(object["pendingSince"]),
    startedAt: asNumber(object["startedAt"]),
    // How long the router took to bring it up, when it has finished: kept apart from `startedAt`,
    // because absent means "not ready yet / not known", not "took no time".
    ...(typeof object["startedIn"] === "number" ? { startedIn: object["startedIn"] } : {}),
    // `toRoomInfo` reads each key explicitly, so the tokens have to be named here or they are
    // dropped on the way in and the detail pane has nothing to show.
    access: toRoomAccess(object["access"]),
    // Same for the owner, which the view shows for the rooms of others.
    owner: asString(object["owner"]),
    // And the profile, which says what size the room was created at.
    profile: asString(object["profile"]),
    // And the image it runs, whole and as its tag alone: the table shows the tag, the detail pane the
    // reference, and both come from the router rather than from either view parsing the other.
    image: asString(object["image"]),
    imageTag: asString(object["imageTag"]),
    // Whether the room follows the deployment's image on entry, as the room itself carries it. Kept apart
    // from "not reported": `false` is the lock, and only an absent field means the router does not say.
    ...(typeof object["autoUpdate"] === "boolean" ? { autoUpdate: object["autoUpdate"] } : {}),
    // And what that size allows, so a view can show the numbers rather than only the name.
    resources: toRoomResources(object["resources"]),
    // And why it died last, if it did: the one thing the room itself can no longer report.
    lastError: toRoomLastError(object["lastError"]),
  };
}

function toRoomStatus(value: Record<string, unknown>, room: string): NdmspcRoomStatus {
  return {
    ...value,
    room: asString(value["room"]) || room,
    name: asString(value["name"]),
    param: asString(value["param"]),
    tracked: value["tracked"] === true,
    exists: value["exists"] === true,
    access: toRoomAccess(value["access"]),
    owner: asString(value["owner"]),
    profile: asString(value["profile"]),
    resources: toRoomResources(value["resources"]),
    lastError: toRoomLastError(value["lastError"]),
  } as NdmspcRoomStatus;
}

function toRoomOpen(value: Record<string, unknown>, room: string): NdmspcRoomOpen {
  return {
    ...value,
    room: asString(value["room"]) || room,
    name: asString(value["name"]),
    access: toRoomAccess(value["access"]),
    owner: asString(value["owner"]),
    // A room opened again carries what its predecessor died of, when the router still knows.
    lastError: toRoomLastError(value["lastError"]),
    // Absent means the router did not say, which is not the same as "it already existed".
    created: value["created"] === undefined ? undefined : value["created"] === true,
  } as NdmspcRoomOpen;
}

function toRoomUpgrade(value: Record<string, unknown>, room: string): NdmspcRoomUpgrade {
  return {
    ...value,
    room: asString(value["room"]) || room,
    name: asString(value["name"]),
    access: toRoomAccess(value["access"]),
    owner: asString(value["owner"]),
  } as NdmspcRoomUpgrade;
}

function toBackup(value: Record<string, unknown>): NdmspcRoomBackup {
  const router = asRecord(value["router"]);
  return {
    version: asNumber(value["version"]),
    createdAt: asNumber(value["createdAt"]),
    router: {
      namespace: asString(router["namespace"]),
      prefix: asString(router["prefix"]),
      param: asString(router["param"]),
      ttl: asNumber(router["ttl"]),
    },
    rooms: asArray(value["rooms"]).map((entry): NdmspcRoomBackupEntry => {
      const room = asRecord(entry);
      const result: NdmspcRoomBackupEntry = {
        room: asString(room["room"]),
        name: asString(room["name"]),
        revision: asString(room["revision"]),
        lastSeen: asNumber(room["lastSeen"]),
      };
      const owner = asString(room["owner"]);
      if (owner !== "") result.owner = owner;
      const profile = asString(room["profile"]);
      if (profile !== "") result.profile = profile;
      const image = asString(room["image"]);
      if (image !== "") result.image = image;
      const snapshot = room["snapshot"];
      if (isRecord(snapshot)) result.snapshot = snapshot;
      return result;
    }),
  };
}

function toConfig(value: Record<string, unknown>): NdmspcRoomConfig {
  const result: NdmspcRoomConfig = { v: asNumber(value["v"]) };
  const file = asString(value["file"]);
  if (file !== "") result.file = file;
  const profile = asString(value["profile"]);
  if (profile !== "") result.profile = profile;

  const steps = asArray(value["steps"])
    .map((entry): NdmspcRoomConfigStep => {
      const step = asRecord(entry);
      const params = asRecord(step["params"]);
      return {
        action: asString(step["action"]),
        ...(Object.keys(params).length > 0 ? { params } : {}),
      };
    })
    .filter((step) => step.action !== "");
  if (steps.length > 0) result.steps = steps;

  const view = asRecord(value["view"]);
  const sessions = asRecord(view["sessions"]);
  const pads = asRecord(view["pads"]);
  const point = view["point"];
  const kept: NdmspcRoomConfig["view"] = {};
  if (Object.keys(sessions).length > 0) kept.sessions = sessions as Record<string, string>;
  if (Object.keys(pads).length > 0) kept.pads = pads;
  if (Array.isArray(point) && point.length > 0) kept.point = point;
  if (Object.keys(kept).length > 0) result.view = kept;
  return result;
}

function toImportResult(value: Record<string, unknown>, room: string): NdmspcRoomImportResult {
  const result: NdmspcRoomImportResult = {
    room: asString(value["room"]) || room,
    name: asString(value["name"]),
    revision: asString(value["revision"]),
  };
  const session = asString(value["session"]);
  if (session !== "") result.session = session;
  const profile = asString(value["profile"]);
  if (profile !== "") result.profile = profile;
  const image = asString(value["image"]);
  if (image !== "") result.image = image;
  const skipped = asArray(value["skipped"])
    .map((entry): NdmspcRoomImportSkip => {
      const skip = asRecord(entry);
      return { setting: asString(skip["setting"]), reason: asString(skip["reason"]) };
    })
    .filter((skip) => skip.setting !== "");
  if (skipped.length > 0) result.skipped = skipped;
  return result;
}

function toRestoreEntry(value: unknown): NdmspcRoomRestoreEntry {
  const entry = asRecord(value);
  const result: NdmspcRoomRestoreEntry = {
    room: asString(entry["room"]),
    name: asString(entry["name"]),
    revision: asString(entry["revision"]),
  };
  const session = asString(entry["session"]);
  if (session !== "") result.session = session;
  const error = asString(entry["error"]);
  if (error !== "") result.error = error;
  const code = asString(entry["code"]);
  if (code !== "") result.code = code;
  return result;
}

/**
 * A stats payload in the shape the UI reads.
 *
 * Exposed for the public landing-page strip, which fetches `/api/ndmspc/stats/summary` over plain
 * HTTP (no MCP handshake) and still needs the same filled-in object.
 */
export function statsSummaryFromPayload(payload: Record<string, unknown>): NdmspcStatsSummary {
  return toStatsSummary(payload);
}

/** A record of `name -> count`, as the router reports version and profile histograms. */
function asCounts(value: unknown): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [key, entry] of Object.entries(asRecord(value))) {
    if (typeof entry === "number" && Number.isFinite(entry)) counts[key] = entry;
  }
  return counts;
}

/** A stats summary in the shape the UI reads, filled in for anything the wire leaves out. */
function toStatsSummary(value: Record<string, unknown>): NdmspcStatsSummary {
  const range = asRecord(value["range"]);
  const users = asRecord(value["users"]);
  const rooms = asRecord(value["rooms"]);
  const ui = asRecord(value["ui"]);
  const versions = asRecord(value["versions"]);
  const server = asRecord(value["server"]);

  const summary: NdmspcStatsSummary = {
    enabled: value["enabled"] === true,
    users: {
      distinct: asNumber(users["distinct"]),
      last24h: asNumber(users["last24h"]),
      last7d: asNumber(users["last7d"]),
      last30d: asNumber(users["last30d"]),
      inRooms: asNumber(users["inRooms"]),
      sessions: asNumber(users["sessions"]),
      totalSessionSeconds: asNumber(users["totalSessionSeconds"]),
      avgSessionSeconds: asNumber(users["avgSessionSeconds"]),
    },
    rooms: {
      opened: asNumber(rooms["opened"]),
      closed: asNumber(rooms["closed"]),
      expired: asNumber(rooms["expired"]),
      failed: asNumber(rooms["failed"]),
      upgraded: asNumber(rooms["upgraded"]),
      active: asNumber(rooms["active"]),
      tracked: asNumber(rooms["tracked"]),
      intervals: asNumber(rooms["intervals"]),
      totalLifetimeSeconds: asNumber(rooms["totalLifetimeSeconds"]),
      totalIdleSeconds: asNumber(rooms["totalIdleSeconds"]),
      avgLifetimeSeconds: asNumber(rooms["avgLifetimeSeconds"]),
      avgIdleSeconds: asNumber(rooms["avgIdleSeconds"]),
      byProfile: asCounts(rooms["byProfile"]),
      byImageTag: asCounts(rooms["byImageTag"]),
    },
    ui: {
      distinct: asNumber(ui["distinct"]),
      sessions: asNumber(ui["sessions"]),
      totalSessionSeconds: asNumber(ui["totalSessionSeconds"]),
      totalIdleSeconds: asNumber(ui["totalIdleSeconds"]),
      avgSessionSeconds: asNumber(ui["avgSessionSeconds"]),
      avgIdleSeconds: asNumber(ui["avgIdleSeconds"]),
    },
    versions: {
      client: asCounts(versions["client"]),
      server: asCounts(versions["server"]),
      imageTag: asCounts(versions["imageTag"]),
    },
    tools: asCounts(value["tools"]),
    series: asArray(value["series"]).map((entry) => {
      const point = asRecord(entry);
      return {
        ts: asNumber(point["ts"]),
        users: asNumber(point["users"]),
        sessions: asNumber(point["sessions"]),
        rooms: asNumber(point["rooms"]),
        activeRooms: asNumber(point["activeRooms"]),
        idleRooms: asNumber(point["idleRooms"]),
      };
    }),
  };

  if (value["range"] !== undefined) {
    summary.range = {
      name: asString(range["name"]),
      from: asNumber(range["from"]),
      to: asNumber(range["to"]),
      bucket: asNumber(range["bucket"]),
    };
  }
  if (value["server"] !== undefined) {
    summary.server = {
      name: asString(server["name"]),
      version: asString(server["version"]),
      public: server["public"] === true,
    };
  }
  if (value["scope"] === "me" || value["scope"] === "all") summary.scope = value["scope"];
  if (typeof value["user"] === "string" && value["user"] !== "") summary.user = value["user"];
  return summary;
}

/** One per-user row in the shape the UI reads. */
function toStatsUser(value: unknown): NdmspcStatsUser {
  const user = asRecord(value);
  return {
    user: asString(user["user"]),
    firstSeen: asNumber(user["firstSeen"]),
    lastSeen: asNumber(user["lastSeen"]),
    roomSessions: asNumber(user["roomSessions"]),
    roomSeconds: asNumber(user["roomSeconds"]),
    uiSessions: asNumber(user["uiSessions"]),
    uiSeconds: asNumber(user["uiSeconds"]),
    uiIdleSeconds: asNumber(user["uiIdleSeconds"]),
    clientVersion: asString(user["clientVersion"]),
    rooms: asArray(user["rooms"]).filter((entry): entry is string => typeof entry === "string"),
    clients: asArray(user["clients"]).filter((entry): entry is string => typeof entry === "string"),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * A value read as a list of strings, or `undefined` when it is not an array.
 *
 * `undefined` is kept apart from `[]` on purpose: the router leaves `imageTags` out entirely when the
 * deployment offers none, and a view has to be able to tell "not offered" from "offered, none".
 */
function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((entry): entry is string => typeof entry === "string");
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
