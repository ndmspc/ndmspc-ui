/**
 * NDMSPC UI — reading a room's reply.
 *
 * A websocket call resolves with the handler's own envelope whatever the outcome, so a refusal
 * arrives as a value rather than a rejection. Reading it is what keeps a refused action from looking
 * like one that simply did nothing. It lives here, beside the session that reads it, rather than in
 * `explorer/` — the room layer must be able to tell a refusal without importing the explorer, which
 * imports the room.
 */

/**
 * The reason a handler refused an action, or "" when it did not.
 *
 * `{"result":"failure","code":…,"error":…}` (a node action refused for its `path` or a missing
 * prerequisite) or a bare `{"error":…}`.
 */
export function failureOf(payload: unknown): string {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return "";
  const record = payload as Record<string, unknown>;
  const error = record["error"];
  if (typeof error === "string" && error !== "") return error;
  if (record["result"] === "failure") {
    const code = record["code"];
    return typeof code === "string" && code !== "" ? code : "The room refused the request";
  }
  return "";
}
