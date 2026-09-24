/**
 * NDMSPC UI — room router URL helpers.
 *
 * Ports of `BaseUrl`, `ServingUrl`, `PageUrl` and `ServingWsUrl` from
 * `ndmspc-room-tui`, so the URLs the UI shows are exactly the ones the router's
 * clients use.
 *
 * The base may be empty here — the router is then the UI's own origin — and the
 * links are still resolved to absolute URLs against the page, so one that is
 * copied carries its host (the TUI's base is always given, so it never has this
 * to do).
 */
import type { NdmspcRoomAccessLevel } from "./types";

/**
 * Normalises a router URL to a bare base: trailing slashes and an already
 * appended `/api/mcp` are removed, so both a base URL and a full MCP endpoint
 * can be passed in.
 */
export function roomBaseUrl(url: string): string {
  let base = url.trim();
  const suffix = "/api/mcp";
  if (base.length >= suffix.length && base.slice(-suffix.length) === suffix) {
    base = base.slice(0, -suffix.length);
  }
  return base.replace(/\/+$/, "");
}

/** The MCP endpoint the room actions are posted to. */
export function roomMcpEndpoint(url: string): string {
  const base = roomBaseUrl(url);
  return base === "" ? "/api/mcp" : `${base}/api/mcp`;
}

/** Whether a URL is absolute (has a scheme), vs. a relative path like `/api`. */
function isAbsolute(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
}

/**
 * A URL as a browser would resolve it: an absolute one is left as it is, a
 * relative one is resolved against the page — so its path (`?room=…` keeps the
 * page's directory) and its host come out right. A page with no `location` (a
 * non-browser render) keeps the relative form.
 */
function absoluteUrl(url: string): string {
  if (isAbsolute(url)) return url;
  const location = globalThis.location;
  if (location === undefined) return url;
  try {
    return new URL(url, location.href).toString();
  } catch {
    return url;
  }
}

/**
 * Query parameter a room accepts its access token in.
 *
 * A room the router gave tokens to refuses traffic without one, so every URL handed out carries the
 * token. It has to be the matching level: a read-only token is refused anything but a GET.
 */
export const ROOM_ACCESS_PARAM = "token";

/**
 * Query parameter a room's page URL carries its access level in (`rw` / `ro`).
 *
 * A link carries one token and no way to tell which level it grants, so the level is stated beside it
 * and a viewer can open read-only without probing. The room itself checks the two agree before it
 * serves the page, so a link whose level was edited does not open.
 */
export const ROOM_LEVEL_PARAM = "access";

/** Appends a room's access token to a URL built for it (nothing without one). */
function withToken(url: string, token?: string): string {
  return token ? `${url}&${ROOM_ACCESS_PARAM}=${encodeURIComponent(token)}` : url;
}

/** Appends the level a link was handed out for (nothing without one). */
function withLevel(url: string, level?: NdmspcRoomAccessLevel): string {
  return level ? `${url}&${ROOM_LEVEL_PARAM}=${level}` : url;
}

/**
 * A room URL opened at another level: its access token is replaced — added, to a
 * URL that carries none — and everything else is left as it was.
 *
 * A room URL carries the token of the level it was handed out for, so switching
 * between a room's read-write and read-only links is this same URL with the other
 * token. A relative URL stays relative, as it does everywhere else here.
 */
export function roomUrlWithToken(url: string, token: string): string {
  if (url.trim() === "") return url;
  const absolute = isAbsolute(url);
  let parsed: URL;
  try {
    parsed = new URL(url, globalThis.location?.origin ?? "http://localhost");
  } catch {
    return url;
  }
  parsed.searchParams.set(ROOM_ACCESS_PARAM, token);
  return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}`;
}

/**
 * The room's API endpoint: what an API client points at to talk to the room.
 *
 * Resolved to an absolute URL, so one shown or copied names its host.
 */
export function roomServingUrl(url: string, roomId: string, token?: string): string {
  return absoluteUrl(
    withToken(`${roomBaseUrl(url)}/api?room=${encodeURIComponent(roomId)}`, token),
  );
}

/**
 * The page to open the room in a browser: the router's own UI carrying the same
 * `?room=` parameter, which the viewer uses to join the room.
 *
 * `level` states the access level the link was handed out for (`rw` / `ro`), so a
 * viewer can open the room read-only without probing the token. Resolved to an
 * absolute URL, so the link that gets handed on carries its host.
 */
export function roomPageUrl(
  url: string,
  roomId: string,
  token?: string,
  level?: NdmspcRoomAccessLevel,
): string {
  return absoluteUrl(
    withLevel(withToken(`${roomBaseUrl(url)}?room=${encodeURIComponent(roomId)}`, token), level),
  );
}

/**
 * The WebSocket URL a client uses to reach a room served by the router. The
 * handshake carries the same `?room=` parameter, which is what keeps the room
 * awake (and wakes it on a cold start).
 *
 * Resolved to an absolute URL first (so an empty base becomes the page's own
 * origin), then its scheme is mapped to `ws`/`wss`.
 */
export function roomServingWsUrl(url: string, roomId: string, token?: string): string {
  const resolved = absoluteUrl(
    `${roomBaseUrl(url)}/ws/root.websocket?room=${encodeURIComponent(roomId)}`,
  );
  const socket = resolved.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  return withToken(socket, token);
}
