/**
 * NDMSPC UI — minimal MCP client.
 *
 * Lists the tools an NDMSPC room exposes over its in-process MCP endpoint
 * (`POST {base}/api/mcp`) and can call one. The list is what the single-room
 * component offers the user; calling is done over the websocket by default, but
 * `callTool` is provided for a caller that would rather use HTTP.
 *
 * JSON-RPC 2.0, the same envelope `NdmspcRoomClient` speaks to the router.
 */
import { beginActivity } from "../activity";
import { roomMcpUrl } from "../room/url";
import type {
  NdmspcMcpClientOptions,
  NdmspcMcpTool,
  NdmspcMcpToolResult,
  NdmspcTutorial,
  NdmspcTutorialStep,
} from "./types";

/** MCP protocol version advertised in the `initialize` handshake. */
const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_NAME = "ndmspc-ui";
/** This build's version; the release pipeline stamps `VITE_APP_VERSION`. */
const CLIENT_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? "0.0.0";
/**
 * How long an MCP request may take. Five minutes: `tools/call` runs the action itself, and a reshape
 * over a real tree is not a request that answers quickly.
 */
const DEFAULT_TIMEOUT_MS = 300_000;

/** An MCP transport or JSON-RPC failure. */
export class NdmspcMcpError extends Error {
  /** JSON-RPC error code, when one was reported. */
  readonly code: number | null;

  constructor(message: string, code: number | null = null) {
    super(message);
    this.name = "NdmspcMcpError";
    this.code = code;
  }
}

export class NdmspcMcpClient {
  private readonly endpoint: string;
  private getAuthHeaders: () => Record<string, string>;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly credentials: RequestCredentials;
  private nextId = 1;
  private initializePromise: Promise<void> | null = null;

  constructor(options: NdmspcMcpClientOptions) {
    this.endpoint = roomMcpUrl(options.baseUrl);
    this.getAuthHeaders = options.getAuthHeaders ?? (() => ({}));
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.credentials = options.credentials ?? "same-origin";
  }

  /** The MCP endpoint in use (for display). */
  get url(): string {
    return this.endpoint;
  }

  /** Replaces the `Authorization` header provider, e.g. when the auth state changes. */
  setAuthHeadersProvider = (provider: (() => Record<string, string>) | undefined): void => {
    this.getAuthHeaders = provider ?? (() => ({}));
  };

  /** Lists the room's tools (`tools/list`). */
  async tools(): Promise<NdmspcMcpTool[]> {
    // Every tools list — the room session's and the HTTP store's — goes through here, so this one
    // registration is what the app-wide overlay shows while a list is in flight (a room scaled to
    // zero can take a while to answer). The `initialize` handshake is covered too, since `call()`
    // performs it first.
    const activity = beginActivity({
      label: "Tool · listing",
      describe: "Finding out which tools this room offers — it can take a moment.",
    });
    try {
      const result = await this.call("tools/list", {});
      return asArray(result["tools"])
        .map(toTool)
        .filter((tool) => tool.name !== "");
    } finally {
      activity.end();
    }
  }

  /** Calls one tool (`tools/call`); throws when the handler reports a failure. */
  async callTool<T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<NdmspcMcpToolResult<T>> {
    const result = await this.call("tools/call", { name, arguments: args });
    const handler = unwrapHandler(result);
    if (result["isError"] === true || handler["result"] === "failure") {
      throw new NdmspcMcpError(asString(handler["error"]) || "The room reported a failure");
    }
    return { payload: handler["payload"] as T };
  }

  /** Performs the `initialize` handshake once, before the first request. */
  private async ensureInitialized(): Promise<void> {
    if (this.initializePromise === null) {
      this.initializePromise = this.send("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: CLIENT_NAME, version: CLIENT_VERSION },
      })
        .then(() => undefined)
        .catch((error: unknown) => {
          // A failed handshake is not remembered: caching it would poison every
          // later call — including the retry that a recovered endpoint deserves.
          // Waiting callers still see this rejection.
          this.initializePromise = null;
          throw error;
        });
    }
    return this.initializePromise;
  }

  private async call(
    method: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    await this.ensureInitialized();
    return this.send(method, params);
  }

  private async send(
    method: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const body = JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method, params });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
        body,
        signal: controller.signal,
        credentials: this.credentials,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new NdmspcMcpError(
          `The room's MCP endpoint did not answer within ${this.timeoutMs} ms`,
        );
      }
      // A refused cross-origin answer never reaches us as a status: the browser
      // reports a bare network failure. Say what that usually means.
      throw new NdmspcMcpError(
        error instanceof Error
          ? `Cannot reach the MCP endpoint: ${error.message}`
          : "Cannot reach the MCP endpoint",
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new NdmspcMcpError(`The MCP endpoint answered HTTP ${response.status}`);
    }

    const json: unknown = await response.json().catch(() => null);
    if (!isRecord(json)) {
      throw new NdmspcMcpError("The MCP endpoint returned an invalid JSON response");
    }
    if (isRecord(json["error"])) {
      const error = json["error"];
      throw new NdmspcMcpError(
        asString(error["message"]) || "The MCP endpoint rejected the request",
        typeof error["code"] === "number" ? error["code"] : null,
      );
    }
    if (!isRecord(json["result"])) {
      throw new NdmspcMcpError("The MCP endpoint returned an unexpected response");
    }
    return json["result"];
  }
}

/** Reads the handler envelope out of a `tools/call` result. */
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
  return {};
}

function toTool(value: unknown): NdmspcMcpTool {
  const tool = isRecord(value) ? value : {};
  const inputSchema = tool["inputSchema"];
  const title = asString(tool["title"]);
  const dependsOn = dependsOnOf(tool["_meta"]);
  const root = rootOf(tool["_meta"]);
  const runButton = runButtonOf(tool["_meta"]);
  const explorer = explorerOf(tool["_meta"]);
  const tutorials = tutorialsOf(tool["_meta"]);
  // What the tool says about itself beyond its name: its key, its group, what that group is called, and
  // the role of a platform control tool. Any of them absent means the room did not publish it.
  const action = metaString(tool["_meta"], "ndmspc.io/action");
  const group = metaString(tool["_meta"], "ndmspc.io/group");
  const groupLabel = metaString(tool["_meta"], "ndmspc.io/groupLabel");
  const control = metaString(tool["_meta"], "ndmspc.io/control");
  return {
    name: asString(tool["name"]),
    description: asString(tool["description"]),
    inputSchema: isRecord(inputSchema) ? inputSchema : {},
    ...(title === "" ? {} : { title }),
    ...(dependsOn.length === 0 ? {} : { dependsOn }),
    ...(root ? { root: true } : {}),
    ...(runButton ? {} : { runButton: false }),
    ...(explorer ? {} : { explorer: false }),
    ...(tutorials.length === 0 ? {} : { tutorials }),
    ...(action === "" ? {} : { action }),
    ...(group === "" ? {} : { group }),
    ...(groupLabel === "" ? {} : { groupLabel }),
    ...(control === "" ? {} : { control }),
  };
}

/** A string a tool published under one of the `ndmspc.io/*` `_meta` keys ("" when it published none). */
function metaString(meta: unknown, key: string): string {
  if (!isRecord(meta)) return "";
  return asString(meta[key]);
}

/**
 * The guided tours a tool declared: `_meta["ndmspc.io/tutorials"]` (an **array** — a tool may offer more
 * than one), else the single `_meta["ndmspc.io/tutorial"]` that a tool with just one publishes. Each is
 * what it is called, what it does, and its steps in order; one with no steps is not a tour and is left
 * out, so a tool that declares none offers none.
 *
 * A room built before tours were named publishes its steps on their own, with no name or description to
 * offer them by. That shape is read too, so such a room still offers its tours — listed by the tool's
 * own name instead, until it runs a build that names them.
 */
function tutorialsOf(meta: unknown): NdmspcTutorial[] {
  if (!isRecord(meta)) return [];
  const declared = meta["ndmspc.io/tutorials"];
  if (Array.isArray(declared)) {
    const out: NdmspcTutorial[] = [];
    for (const entry of declared) {
      const one = tutorialOf(entry);
      if (one !== undefined) out.push(one);
    }
    return out;
  }
  // The single form — and where the old "the steps are the array" shape arrives.
  const single = meta["ndmspc.io/tutorial"];
  const one = tutorialOf(Array.isArray(single) ? { steps: single } : single);
  return one === undefined ? [] : [one];
}

/** One tour, as the object that declares it says it. */
function tutorialOf(value: unknown): NdmspcTutorial | undefined {
  const named = isRecord(value) ? value : {};
  const steps = tutorialStepsOf(named["steps"]);
  if (steps.length === 0) return undefined;
  const order = named["order"];
  return {
    name: asString(named["name"]),
    description: asString(named["description"]),
    ...(typeof order === "number" && Number.isFinite(order) ? { order } : {}),
    steps,
  };
}

/** A tour's steps, in order, keeping only the ones that say what to do. */
function tutorialStepsOf(value: unknown): NdmspcTutorialStep[] {
  const steps: NdmspcTutorialStep[] = [];
  for (const raw of asArray(value)) {
    if (!isRecord(raw)) continue;
    const action = asString(raw["action"]);
    const show = asString(raw["show"]);
    if (action === "" && show === "") continue;
    const params = raw["params"];
    const click = asString(raw["click"]);
    const expand = asString(raw["expand"]);
    const advanceOn = asString(raw["advanceOn"]);
    const body = asString(raw["body"]);
    steps.push({
      ...(action === "" ? {} : { action }),
      ...(isRecord(params) ? { params } : {}),
      ...(click === "" ? {} : { click }),
      ...(expand === "" ? {} : { expand }),
      ...(show === "" ? {} : { show }),
      ...(advanceOn === "" ? {} : { advanceOn }),
      ...(raw["next"] === false ? { next: false } : {}),
      ...(raw["waitForIdle"] === true ? { waitForIdle: true } : {}),
      // What the step requires of a form it points into (`{field, equals}`): read as it stands, since what
      // a requirement may name is the step's own business and only a card ever checks it.
      ...(isRecord(raw["needs"]) ? { needs: raw["needs"] } : {}),
      ...(body === "" ? {} : { body }),
    });
  }
  return steps;
}

/**
 * Whether a tool gives its step a Run button. A tool that works through its own form says so under
 * `_meta["ndmspc.io/run"]`; every other tool is run, so the flag is only ever published as `false`.
 */
function runButtonOf(meta: unknown): boolean {
  if (!isRecord(meta)) return true;
  return meta["ndmspc.io/run"] !== false;
}

/**
 * Whether a person is offered a tool. A tool that is only ever called on the room's behalf says so under
 * `_meta["ndmspc.io/explorer"]`; every other tool is offered, so the flag is only ever published as
 * `false`.
 */
function explorerOf(meta: unknown): boolean {
  if (!isRecord(meta)) return true;
  return meta["ndmspc.io/explorer"] !== false;
}

/** The prerequisites a tool published under `_meta["ndmspc.io/dependsOn"]`. */
function dependsOnOf(meta: unknown): string[] {
  if (!isRecord(meta)) return [];
  return asArray(meta["ndmspc.io/dependsOn"]).filter(
    (value): value is string => typeof value === "string",
  );
}

/** Whether a tool published that it starts a combination on its own (`_meta["ndmspc.io/root"]`). */
function rootOf(meta: unknown): boolean {
  return isRecord(meta) && meta["ndmspc.io/root"] === true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
