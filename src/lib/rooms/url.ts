/**
 * NDMSPC UI — room router URL helpers.
 *
 * Ports of `BaseUrl`, `ServingUrl`, `PageUrl` and `ServingWsUrl` from
 * `ndmspc-room-tui`, so the URLs the UI shows are exactly the ones the router's
 * clients use.
 */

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

/**
 * Query parameter a room accepts its access token in.
 *
 * A room the router gave tokens to refuses traffic without one, so every URL handed out carries the
 * token. It has to be the matching level: a read-only token is refused anything but a GET.
 */
export const ROOM_ACCESS_PARAM = "token";

/** Appends a room's access token to a URL built for it (nothing without one). */
function withToken(url: string, token?: string): string {
  return token ? `${url}&${ROOM_ACCESS_PARAM}=${encodeURIComponent(token)}` : url;
}

/**
 * The room's API endpoint: what an API client points at to talk to the room.
 */
export function roomServingUrl(url: string, roomId: string, token?: string): string {
  return withToken(`${roomBaseUrl(url)}/api?room=${encodeURIComponent(roomId)}`, token);
}

/**
 * The page to open the room in a browser: the router's own UI carrying the same
 * `?room=` parameter, which the viewer uses to join the room.
 */
export function roomPageUrl(url: string, roomId: string, token?: string): string {
  return withToken(`${roomBaseUrl(url)}?room=${encodeURIComponent(roomId)}`, token);
}

/**
 * The WebSocket URL a client uses to reach a room served by the router. The
 * handshake carries the same `?room=` parameter, which is what keeps the room
 * awake (and wakes it on a cold start).
 */
export function roomServingWsUrl(url: string, roomId: string, token?: string): string {
  const base = roomBaseUrl(url)
    .replace(/^https:/, "wss:")
    .replace(/^http:/, "ws:");
  return withToken(`${base}/ws/root.websocket?room=${encodeURIComponent(roomId)}`, token);
}
