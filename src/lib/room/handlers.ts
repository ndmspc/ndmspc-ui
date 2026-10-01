/**
 * NDMSPC UI — single-room websocket message handlers.
 *
 * Most events from an NDMSPC room are handled the same way (connection info,
 * heartbeats, client lists). The built-in handlers below cover those; a tool
 * that needs something extra registers its own {@link NdmspcMessageHandler},
 * which is consulted before the built-ins (see {@link NdmspcWsClientOptions}).
 */
import type {
  NdmspcClientSample,
  NdmspcCombinations,
  NdmspcHandlerContext,
  NdmspcMessageHandler,
  NdmspcWorkspace,
  NdmspcWsClientInfo,
  NdmspcWsFrame,
} from "./types";

/** How long a client-count sample is kept in the trend. */
const HISTORY_WINDOW_MS = 5 * 60 * 1000;

/** Appends a count sample to the trend, dropping the ones that fell out of the window. */
function withSample(
  history: NdmspcClientSample[],
  count: number | null,
  now: number,
): NdmspcClientSample[] | null {
  if (count === null) return null;
  const kept = history.filter((sample) => now - sample.timestamp <= HISTORY_WINDOW_MS);
  return [...kept, { timestamp: now, count }];
}

/** Reads `payload` as an object (or an empty one). */
function payloadOf(frame: NdmspcWsFrame): Record<string, unknown> {
  const payload = frame.payload;
  return typeof payload === "object" && payload !== null && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Reads the `users` array the client events carry. */
function clientListOf(value: unknown): NdmspcWsClientInfo[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): NdmspcWsClientInfo => {
      const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<
        string,
        unknown
      >;
      const wsId = asNumber(item["wsId"]) ?? -1;
      const username = typeof item["username"] === "string" ? item["username"] : "";
      const connectedAt = asNumber(item["connectedAt"]);
      return connectedAt === null ? { wsId, username } : { wsId, username, connectedAt };
    })
    .filter((client) => client.wsId >= 0 && client.username !== "");
}

function matchesEvent(event: string): (frame: NdmspcWsFrame) => boolean {
  return (frame) => frame.event === event;
}

/** `welcome`: this client's `wsId` and username. */
const welcomeHandler: NdmspcMessageHandler = {
  name: "welcome",
  match: matchesEvent("welcome"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const wsId = asNumber(payload["wsId"]);
    const username = typeof payload["username"] === "string" ? payload["username"] : "";
    ctx.patch({
      ...(wsId === null ? {} : { selfId: wsId }),
      ...(username === "" ? {} : { username }),
    });
  },
};

/** `heartbeat`: clients, server start time and the last-heartbeat clock. */
const heartbeatHandler: NdmspcMessageHandler = {
  name: "heartbeat",
  match: matchesEvent("heartbeat"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const clients = asNumber(payload["clients"]);
    const serverStartedAt = asNumber(payload["serverStartedAt"]);
    const clientList = clientListOf(payload["users"]);
    const now = Date.now();
    const clientHistory = withSample(ctx.state.clientHistory, clients, now);
    ctx.patch({
      lastHeartbeat: now,
      heartbeat: payload,
      ...(clients === null ? {} : { clients }),
      ...(clientHistory === null ? {} : { clientHistory }),
      ...(serverStartedAt === null ? {} : { serverStartedAt }),
      ...(clientList.length === 0 ? {} : { clientList }),
    });
  },
};

/** `clients`: the client count and list. */
const clientsHandler: NdmspcMessageHandler = {
  name: "clients",
  match: matchesEvent("clients"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const count = asNumber(payload["count"]);
    const clientList = clientListOf(payload["users"]);
    const clientHistory = withSample(ctx.state.clientHistory, count, Date.now());
    ctx.patch({
      ...(count === null ? {} : { clients: count }),
      ...(clientHistory === null ? {} : { clientHistory }),
      ...(clientList.length === 0 ? {} : { clientList }),
    });
  },
};

/**
 * Reads `payload.combinations` from an `ngnt` frame, or null when it carries none (most `ngnt`
 * frames carry a map/spectra/content update, not the tree).
 */
function combinationsOf(payload: Record<string, unknown>): NdmspcCombinations | null {
  const combinations = payload["combinations"];
  if (typeof combinations !== "object" || combinations === null || Array.isArray(combinations)) {
    return null;
  }
  const entry = combinations as Record<string, unknown>;
  const active = Array.isArray(entry["active"])
    ? entry["active"].filter((id): id is string => typeof id === "string")
    : [];
  const roots = Array.isArray(entry["roots"])
    ? (entry["roots"] as NdmspcCombinations["roots"])
    : [];
  return { active, roots };
}

/** True for a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the workspace schema out of a frame, or null when it carries none.
 *
 * The dispatch broadcast nests it as `payload.workspace.schema.properties` (one schema per action,
 * keyed by short name, carrying the server's live defaults); a `health` POST sends the raw
 * properties map instead, and a map drill-down sends a single action's schema — both read as the
 * same thing here.
 */
function workspaceOf(payload: Record<string, unknown>): NdmspcWorkspace | null {
  const workspace = payload["workspace"];
  if (!isRecord(workspace)) return null;

  const schema = isRecord(workspace["schema"]) ? workspace["schema"] : null;
  const source = schema !== null ? schema["properties"] : workspace;
  if (!isRecord(source)) return null;

  const properties: Record<string, Record<string, unknown>> = {};
  for (const [key, value] of Object.entries(source)) {
    if (isRecord(value)) properties[key] = value;
  }
  // Nothing usable in this frame (e.g. a frame that only carries the tree): leave the defaults be.
  if (Object.keys(properties).length === 0) return null;

  const group =
    schema !== null && typeof schema["group"] === "string" ? schema["group"] : undefined;
  return { ...(group === undefined ? {} : { group }), properties };
}

/**
 * `ngnt`: the session's combination tree (the instances created and the active path) and the live
 * workspace schema, whose `default`s are what the Inspector's forms start from.
 */
const ngntHandler: NdmspcMessageHandler = {
  name: "message",
  match: matchesEvent("message"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const combinations = combinationsOf(payload);
    const workspace = workspaceOf(payload);
    if (combinations === null && workspace === null) return;

    // A frame may carry only some of the actions' schemas, so a workspace is merged into what is
    // already known rather than replacing it.
    const merged =
      workspace === null
        ? undefined
        : {
            ...workspace,
            properties: { ...(ctx.state.workspace?.properties ?? {}), ...workspace.properties },
          };

    ctx.patch({
      ...(combinations === null ? {} : { combinations }),
      ...(merged === undefined ? {} : { workspace: merged }),
    });
  },
};

/**
 * The built-in handlers, tried in order after any caller-supplied ones.
 *
 * Returned fresh on each call so a client can keep its own copy without one
 * instance's state leaking into another's.
 */
export function defaultHandlers(): NdmspcMessageHandler[] {
  return [welcomeHandler, heartbeatHandler, clientsHandler, ngntHandler];
}
