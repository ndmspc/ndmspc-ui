/**
 * NDMSPC UI — single-room URL helpers.
 *
 * A "room" here is one NDMSPC server session: the component is pointed at its
 * `/api` endpoint (e.g. `http://localhost:8080/api`, optionally carrying
 * `?room=<id>`) and the websocket is derived from it. This is the single-room
 * counterpart of the room *router* helpers in `../rooms/url.ts` — keep the two
 * apart: `rooms/` drives the router (many rooms), `room/` drives one room.
 */
import { ROOM_ACCESS_PARAM } from "../rooms/url";

/** Options appended to a room's derived URLs. */
export interface NdmspcRoomUrlOptions {
  /** Room id for a server fronted by the router (`?room=<id>`). */
  room?: string;
  /** Room access token (`?token=<hex>`), for a room that enforces one. */
  token?: string;
}

/** Normalises an `/api` URL to a bare base: trimmed, without trailing slashes. */
export function roomApiBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** Whether a URL is absolute (has a scheme), vs. a relative path like `/api`. */
function isAbsolute(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
}

/** `http`/`https` → `ws`/`wss`, leaving anything else untouched. */
function toWsProtocol(protocol: string): string {
  if (protocol === "https:") return "wss:";
  if (protocol === "http:") return "ws:";
  return protocol;
}

/**
 * The websocket URL for a room's `/api` endpoint.
 *
 * `/api` is replaced by `/ws/root.websocket` and the scheme by its `ws`/`wss`
 * counterpart; a `room`/`token` is appended as a query parameter. A relative
 * `/api` URL yields a relative websocket path (the browser resolves it against
 * the page's own origin).
 */
export function roomWsUrl(apiUrl: string, options: NdmspcRoomUrlOptions = {}): string {
  const base = roomApiBase(apiUrl);
  if (base === "") return "";

  const absolute = isAbsolute(base);
  let parsed: URL;
  try {
    parsed = new URL(base, globalThis.location?.origin ?? "http://localhost");
  } catch {
    return "";
  }

  parsed.protocol = toWsProtocol(parsed.protocol);
  // Strip a trailing `/api` — or a full `/api/mcp` endpoint — before appending
  // the websocket path, so either form of `apiUrl` derives the same URL.
  const basePath = parsed.pathname
    .replace(/\/mcp\/?$/, "")
    .replace(/\/api\/?$/, "")
    .replace(/\/$/, "");
  parsed.pathname = `${basePath}/ws/root.websocket`;
  if (options.room) parsed.searchParams.set("room", options.room);
  if (options.token) parsed.searchParams.set(ROOM_ACCESS_PARAM, options.token);

  return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}`;
}

/**
 * The MCP endpoint (`POST /api/mcp`) for a room's `/api` URL — the same JSON-RPC
 * endpoint the room tools are listed from.
 */
export function roomMcpUrl(apiUrl: string): string {
  const base = roomApiBase(apiUrl);
  if (base === "") return "/api/mcp";

  const absolute = isAbsolute(base);
  let parsed: URL;
  try {
    parsed = new URL(base, globalThis.location?.origin ?? "http://localhost");
  } catch {
    return `${base}/mcp`;
  }
  // Append `/mcp` to the path (before any query string), so an `apiUrl` that
  // carries `?room=<id>` yields `.../api/mcp?room=<id>` and not `...?room=<id>/mcp`.
  if (!parsed.pathname.endsWith("/mcp")) {
    parsed.pathname = `${parsed.pathname.replace(/\/$/, "")}/mcp`;
  }
  return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}`;
}

/** The room id a room's `/api` URL names (`?room=`); "" for one that names none. */
export function roomIdOf(apiUrl: string): string {
  const parsed = parseApiUrl(apiUrl);
  if (parsed === null) return "";
  return parsed.searchParams.get("room") ?? "";
}

/**
 * The router base a room's `/api` URL sits under.
 *
 * A room reached through the router is addressed as `<router>/api?room=<id>`, and the router's own
 * endpoint is `<router>/api/mcp` — so the room's path and query come off, and what is left is what a
 * caller asks the router *about* the room with (`room/status`, `room/list`). A relative `/api` URL
 * yields "" — the router is the page's own origin, which `/api/mcp` already means.
 */
export function roomRouterBaseOf(apiUrl: string): string {
  const base = roomApiBase(apiUrl);
  if (base === "") return "";

  const parsed = parseApiUrl(base);
  if (parsed === null) return "";
  const path = parsed.pathname.replace(/\/api\/?$/, "").replace(/\/$/, "");
  return isAbsolute(base) ? `${parsed.origin}${path}` : path;
}

/** A room's `/api` URL as a URL, or `null` when it cannot be read as one. */
function parseApiUrl(apiUrl: string): URL | null {
  const base = roomApiBase(apiUrl);
  if (base === "") return null;
  try {
    return new URL(base, globalThis.location?.href ?? "http://localhost");
  } catch {
    return null;
  }
}
