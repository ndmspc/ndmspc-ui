/**
 * NDMSPC UI — combination actions.
 *
 * A tool name is its handler key with `/` written as `_` (`ngnt/reshape` ↔ `ngnt_reshape`), and a
 * tool's `dependsOn` names the handler keys it must sit under. So the actions a session exposes say
 * which may follow which: a node's **next steps** are the tools that depend on its action, and an
 * action with no dependency starts a new combination. Only groups that declare a dependency take
 * part — `health`, `state` and the room actions stay out of the Explorer.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import { splitToolName } from "../tools";
import type { NdmspcRenderAction } from "../viewport/types";

/** The tool name of a handler key (`ngnt/map` → `ngnt_map`). */
export function toolNameOf(handlerKey: string): string {
  return handlerKey.replace(/\//g, "_");
}

/**
 * Carry out an action a form's tree node carries — expanding a folder, drawing an object — over the
 * session. The `path` is the combination the form belongs to (the parent a new step would attach to);
 * an action that is not part of a combination (the browser's internal ones) ignores it.
 */
export function dispatchFieldAction(
  session: NdmspcRoomSession,
  action: NdmspcRenderAction,
  path: string[],
): Promise<unknown> {
  const args: Record<string, unknown> = { method: action.method, ...(action.payload ?? {}) };
  if (path.length > 0) args["path"] = path;
  // The reply is handed back rather than dropped: a click on a tree node (expanding a folder, drawing
  // an object) that the room refuses has to be able to say why - otherwise it looks like the control
  // is dead, and the reason is only in the message log.
  return session.invoke(toolNameOf(action.path), args);
}

/**
 * The tools that take part in the combination tree: those of any group in which at least one action
 * declares a dependency. A group that declares none keeps its plain, single-session behaviour and
 * has no tree to show.
 */
export function explorerTools(tools: NdmspcMcpTool[]): NdmspcMcpTool[] {
  const groups = new Set(
    tools
      .filter((tool) => (tool.dependsOn ?? []).length > 0)
      .map((tool) => splitToolName(tool.name).group),
  );
  return tools.filter((tool) => groups.has(splitToolName(tool.name).group));
}

/** The actions that start a new combination: the group's actions with no prerequisite. */
export function rootTools(tools: NdmspcMcpTool[]): NdmspcMcpTool[] {
  return explorerTools(tools).filter((tool) => (tool.dependsOn ?? []).length === 0);
}

/** The actions that may be created under `action` (a handler key): tools that depend on it. */
export function childTools(tools: NdmspcMcpTool[], action: string): NdmspcMcpTool[] {
  return explorerTools(tools).filter((tool) => (tool.dependsOn ?? []).includes(action));
}

/**
 * The reason a handler refused an action, or "" when it did not.
 *
 * A websocket call resolves with the handler's own envelope whatever the outcome, so a refusal
 * arrives as a value rather than a rejection: `{"result":"failure","code":…,"error":…}` (a node
 * action refused for its `path` or a missing prerequisite) or a bare `{"error":…}`. Reading it is
 * what keeps a refused action from looking like one that simply did nothing.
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

/**
 * The path a create resolved to, or undefined when the answer does not name one.
 *
 * A node action answers with the combination it landed on (`{"combination":{"path":["i1","i4"]}}`):
 * the node it reused when nothing changed, or the sibling it made when something did. Reading it is
 * what lets a caller select what actually happened, instead of assuming.
 */
export function createdPathOf(payload: unknown): string[] | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const combination = (payload as Record<string, unknown>)["combination"];
  if (typeof combination !== "object" || combination === null) return undefined;
  const path = (combination as Record<string, unknown>)["path"];
  if (!Array.isArray(path)) return undefined;
  const ids = path.filter((id): id is string => typeof id === "string");
  return ids.length > 0 ? ids : undefined;
}

/**
 * A tool's `inputSchema` with the server's live `default`s merged in.
 *
 * The tool's schema says what a field *is* (its type, enum, description, and a placeholder default);
 * the workspace schema the server republishes as actions run says what it would be filled with *now*
 * — the file last opened, the levels last used, the pads last drawn on. The live `default` wins, so
 * a form starts on what the room would do again.
 */
/** The keywords the live workspace is the authority on; the tool's declaration carries the rest. */
const LIVE_KEYWORDS = ["enum", "items", "format", "default", "nodes"] as const;

export function withLiveDefaults(
  schema: Record<string, unknown> | undefined,
  live: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (schema === undefined || live === undefined) return schema;
  const liveProperties = live["properties"];
  if (!isRecord(liveProperties)) return schema;

  const own = isRecord(schema["properties"]) ? schema["properties"] : {};
  const properties: Record<string, unknown> = { ...own };
  for (const [key, value] of Object.entries(liveProperties)) {
    if (!isRecord(value)) continue;
    const current = isRecord(properties[key]) ? (properties[key] as Record<string, unknown>) : {};
    const next: Record<string, unknown> = { ...current };
    let changed = false;
    // The same keywords the server merges into `tools/list`: a form built from a schema fetched
    // before this action first ran would otherwise offer nothing — a select with nothing to select, a
    // multi-select with no names, a tree with no nodes — because the options only exist in the live
    // workspace schema.
    for (const keyword of LIVE_KEYWORDS) {
      if (value[keyword] === undefined) continue;
      next[keyword] = value[keyword];
      changed = true;
    }
    if (changed) properties[key] = next;
  }
  return { ...schema, properties };
}

/** True for a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
