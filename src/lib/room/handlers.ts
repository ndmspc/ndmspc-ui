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
  NdmspcHandlerContext,
  NdmspcMessageHandler,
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
 * The built-in handlers, tried in order after any caller-supplied ones.
 *
 * Returned fresh on each call so a client can keep its own copy without one
 * instance's state leaking into another's.
 */
export function defaultHandlers(): NdmspcMessageHandler[] {
  return [welcomeHandler, heartbeatHandler, clientsHandler];
}
