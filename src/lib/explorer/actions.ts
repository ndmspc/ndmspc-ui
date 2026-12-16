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
import type { NdmspcCombinationNode } from "../room/types";
import { splitToolName } from "../tools";
import type { NdmspcRenderAction } from "../viewport/types";

/** The tool name of a handler key (`ngnt/map` → `ngnt_map`). */
export function toolNameOf(handlerKey: string): string {
  return handlerKey.replace(/\//g, "_");
}

/**
 * A tool's action as a handler key (`ngnt_reshape` → `ngnt/reshape`).
 *
 * The room's own published key (`_meta["ndmspc.io/action"]`) is used when it is there, since the MCP name
 * flattens a key with a subgroup in a way that cannot be undone (`ndmspc_ngnt_open`); otherwise it is read
 * back out of the name.
 */
export function actionOfTool(tool: NdmspcMcpTool): string {
  if (tool.action !== undefined && tool.action !== "") return tool.action;
  const { group, action } = splitToolName(tool.name);
  return group === "" ? action : `${group}/${action}`;
}

/**
 * The branch a tour's focus opens: `sessionPath` up to the node whose action is the focused tool's
 * prerequisite, or `[]` when the tool starts a combination.
 *
 * The focus names an action, not a node: the pane puts the fresh form where that action may be added
 * (below its prerequisite, or at the top). A prerequisite that has not run leaves the path empty, so the
 * form appears where the pipeline starts rather than pointing at another session's node.
 */
export function focusBranchOf(
  action: string,
  sessionPath: string[],
  roots: NdmspcCombinationNode[],
  tools: NdmspcMcpTool[],
): string[] {
  const tool = tools.find((candidate) => actionOfTool(candidate) === action);
  const parent = (tool?.dependsOn ?? [])[0];
  if (parent === undefined) return [];
  const out: string[] = [];
  let siblings = roots;
  for (const id of sessionPath) {
    const node = siblings.find((one) => one.id === id);
    if (node === undefined) break;
    out.push(id);
    if (node.action === parent) return out;
    siblings = node.children;
  }
  return out;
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
  // An action that starts a combination of its own (`root`) must not inherit the one it was clicked
  // in: the server refuses a path a root action cannot nest under, and the reply names the group and
  // session to follow instead.
  if (path.length > 0 && action.root !== true) args["path"] = path;
  // The reply is handed back rather than dropped: a click on a tree node (expanding a folder, drawing
  // an object) that the room refuses has to be able to say why - otherwise it looks like the control
  // is dead, and the reason is only in the message log.
  return session.invoke(toolNameOf(action.path), args);
}

/**
 * Re-display a step from what its form now holds.
 *
 * A field the schema marks `refresh` says its change re-derives what the step shows. That is a **PATCH**
 * of the step's own node — it updates the step rather than adding one to the combination, and the drawing
 * comes back the way any other does, as a `payload.pad` frame the pads already fold in. `path` is the step
 * itself, not the parent a new step would attach to.
 */
export function refreshStep(
  session: NdmspcRoomSession,
  toolName: string,
  values: Record<string, unknown>,
  path: string[],
): Promise<unknown> {
  return session.invoke(toolName, { method: "PATCH", ...values, path });
}

/**
 * The tools that take part in the combination tree: those of any group in which at least one action
 * declares a dependency **or says it starts a combination on its own** (`root`). A group that declares
 * neither keeps its plain, single-session behaviour and has no tree to show.
 */
export function explorerTools(tools: NdmspcMcpTool[]): NdmspcMcpTool[] {
  const groups = new Set(
    tools
      .filter((tool) => (tool.dependsOn ?? []).length > 0 || tool.root === true)
      .map(groupNameOf),
  );
  return tools.filter((tool) => groups.has(groupNameOf(tool)));
}

/**
 * The group a tool belongs to: what the server published, else what its name says. The MCP name flattens
 * `/` to `_`, so the published group is the only correct answer for a name with a subgroup.
 */
function groupNameOf(tool: NdmspcMcpTool): string {
  return tool.group ?? splitToolName(tool.name).group;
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
 * Defined in `room/reply.ts` — the room layer reads a refusal too (to report a run's outcome) and must
 * not import the explorer, which imports the room. Re-exported here so callers keep finding it beside
 * the other action helpers.
 */
export { failureOf } from "../room/reply";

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
 * The tool's schema says what a field *is* (its type, enum, description, and the default a fresh form
 * starts on); the workspace schema the server republishes as actions run says what the room holds
 * *now* — the options it can offer, the levels last used, the pads last drawn on. The live options are
 * taken (a select with nothing to select, or a tree with no nodes, is useless), but a field the tool
 * gives a `default` keeps it: a new form starts on the tool's own default, not on whatever was used
 * last. Only a field the tool leaves open falls back to the live one.
 *
 * A field whose default is **data**, not a preference — the items a tool lists from what it collected,
 * the choices another field's answer publishes — says so with `liveDefault: true`: its live default
 * always wins, even over one the form already carries (the copy `tools/list` baked in when it was
 * listed, which is stale as soon as the data grows). Without the flag, such a list stayed empty for
 * ever while the data it names arrived.
 *
 * The keywords the live workspace is the authority on; the tool's declaration carries the rest.
 * `hidden` is one of them, with `format`: a tool declares a field whose choices only exist after a step
 * has run (the parameters a query returns, the label keys a legend offers) and has to start it hidden —
 * only the live schema knows whether there is anything to offer yet, so the declaration's `hidden: true`
 * must not outlive the answer that fills it.
 *
 * `axisLabels`/`axisNames` are data too: they name what a levels field's rows offer (the axes of the
 * object being looked at, the parameters an answer carries). A tool declares them at load time, before it
 * can know either, so the live schema is the one that read the answer.
 */
const LIVE_KEYWORDS = [
  "enum",
  "items",
  "format",
  "default",
  "nodes",
  "hidden",
  "axisLabels",
  "axisNames",
] as const;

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
    // The live default is the answer for a field whose default is whatever the room holds now.
    const liveDefault = value["liveDefault"] === true;
    let changed = false;
    // The same keywords the server merges into `tools/list`: a form built from a schema fetched
    // before this action first ran would otherwise offer nothing — a select with nothing to select, a
    // multi-select with no names, a tree with no nodes — because the options only exist in the live
    // workspace schema.
    for (const keyword of LIVE_KEYWORDS) {
      if (value[keyword] === undefined) continue;
      // A `default` the tool declares is the form's starting value, and the live one is only the
      // fallback for a field the tool leaves open — so it never overrides the tool's own. A field marked
      // `liveDefault` is the exception: its default *is* the room's data, so what the room says now wins.
      if (keyword === "default" && !liveDefault && current["default"] !== undefined) continue;
      next[keyword] = value[keyword];
      changed = true;
    }
    if (liveDefault) {
      next["liveDefault"] = true;
      changed = true;
    }
    if (changed) properties[key] = next;
  }
  return {
    ...schema,
    // The live schema is the authority on the form's own `hint` too: it is built from what the room
    // holds now (the axes and their bins, say), where the tool's copy is whatever it was when the
    // tools were last listed - which is once per connection, so a state-dependent hint would otherwise
    // show or not depending on when the page happened to be opened.
    ...(typeof live["hint"] === "string" ? { hint: live["hint"] } : {}),
    properties,
  };
}

/** True for a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
