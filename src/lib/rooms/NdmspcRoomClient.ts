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
  NdmspcRoomAccess,
  NdmspcRoomBackup,
  NdmspcRoomBackupEntry,
  NdmspcRoomClientOptions,
  NdmspcRoomClose,
  NdmspcRoomInfo,
  NdmspcRoomList,
  NdmspcRoomOpen,
  NdmspcRoomPhase,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomState,
  NdmspcRoomStatus,
} from "./types";
import { roomMcpEndpoint } from "./url";

/** MCP protocol version advertised in the `initialize` handshake. */
const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_NAME = "ndmspc-ui";
const CLIENT_VERSION = "1.0.0";
const DEFAULT_TIMEOUT_MS = 15_000;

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

  /** Lists the rooms the router is tracking, with the idle TTL. */
  async list(): Promise<NdmspcRoomList> {
    const payload = await this.callTool("room_list", { method: "GET" });
    return {
      rooms: asArray(payload["rooms"]).map(toRoomInfo),
      ttl: asNumber(payload["ttl"]),
      // Absent means the router did not say - an older one - which is not the same as "no".
      admin: payload["admin"] === undefined ? undefined : payload["admin"] === true,
    };
  }

  /**
   * Ensures a room exists and returns the URL that serves it.
   *
   * Defaults to `wait: false`: the router creates the room in the background and
   * answers at once with `state: "preparing"`, so the UI stays responsive and can
   * create several rooms one after another — the same behaviour as the TUI.
   */
  async open(room: string, options: { wait?: boolean } = {}): Promise<NdmspcRoomOpen> {
    const payload = await this.callTool("room_open", {
      method: "POST",
      room,
      wait: options.wait ?? false,
    });
    return toRoomOpen(payload, room);
  }

  /** Reports a room's state, revision and creation phase. */
  async status(room: string): Promise<NdmspcRoomStatus> {
    const payload = await this.callTool("room_status", { method: "GET", room });
    return toRoomStatus(payload, room);
  }

  /** Deletes a room's HTTPRoute and Knative Service. */
  async close(room: string): Promise<NdmspcRoomClose> {
    const payload = await this.callTool("room_close", { method: "DELETE", room });
    return { room: asString(payload["room"]) || room, name: asString(payload["name"]) };
  }

  /** Exports every tracked room and its session as one document. */
  async backup(): Promise<NdmspcRoomBackup> {
    const payload = await this.callTool("room_backup", { method: "GET" });
    return toBackup(payload);
  }

  /** Ensures every room named in a backup document and replays its session. */
  async restore(
    document: NdmspcRoomBackup | Record<string, unknown>,
  ): Promise<NdmspcRoomRestoreResult> {
    const payload = await this.callTool("room_restore", { method: "POST", document });
    return {
      restored: asArray(payload["restored"]).map(toRestoreEntry),
      failed: asArray(payload["failed"]).map(toRestoreEntry),
    };
  }

  /** Performs the MCP `initialize` handshake once, before the first `tools/call`. */
  private async ensureInitialized(): Promise<void> {
    if (this.initializePromise === null) {
      this.initializePromise = this.send("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: CLIENT_NAME, version: CLIENT_VERSION },
      }).then(() => undefined);
    }
    return this.initializePromise;
  }

  private async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    await this.ensureInitialized();
    // Who this view is, when it knows: the router reads it as an asserted owner, and never lets it
    // override an identity it verified itself. Both names go when the view has both, since an admin
    // list may be written in either - the owner is what names the rooms it creates.
    const owner = this.getOwner();
    const email = this.getOwnerEmail();
    const withOwner =
      owner === ""
        ? args
        : { ...args, owner, ...(email === "" || email === owner ? {} : { owner_email: email }) };
    const result = await this.send("tools/call", { name, arguments: withOwner });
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
  ): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    const response = await this.post(body);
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
    if (!isRecord(json["result"])) {
      throw new NdmspcRoomError(
        "The room router returned an unexpected response",
        "",
        response.status,
      );
    }
    return json["result"];
  }

  private async post(body: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.endpoint, {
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
    }
  }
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
    state: asString(object["state"]) as NdmspcRoomState | "",
    preparing: object["preparing"] === true,
    phase: asString(object["phase"]) as NdmspcRoomPhase | "",
    error: asString(object["error"]),
    code: asString(object["code"]),
    startedAt: asNumber(object["startedAt"]),
    // `toRoomInfo` reads each key explicitly, so the tokens have to be named here or they are
    // dropped on the way in and the detail pane has nothing to show.
    access: toRoomAccess(object["access"]),
    // Same for the owner, which the view shows for the rooms of others.
    owner: asString(object["owner"]),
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
  } as NdmspcRoomStatus;
}

function toRoomOpen(value: Record<string, unknown>, room: string): NdmspcRoomOpen {
  return {
    ...value,
    room: asString(value["room"]) || room,
    name: asString(value["name"]),
    access: toRoomAccess(value["access"]),
    owner: asString(value["owner"]),
    // Absent means the router did not say, which is not the same as "it already existed".
    created: value["created"] === undefined ? undefined : value["created"] === true,
  } as NdmspcRoomOpen;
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
      const snapshot = room["snapshot"];
      if (isRecord(snapshot)) result.snapshot = snapshot;
      return result;
    }),
  };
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
