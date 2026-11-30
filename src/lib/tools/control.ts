/**
 * NDMSPC UI — the platform's own control tools.
 *
 * A room's control tools — the ones that set its group, open a session, read or reset its state, write a
 * combination out as a macro, load the macro behind a tool — are named by the server like any other tool, and
 * its naming rule lets a tool say **what it is for** rather than making a client know a name:
 * `_meta["ndmspc.io/control"]` carries the role (`"session"`, `"group"`, `"state"`, `"heartbeat"`,
 * `"health"`, `"macro"`, `"warmup"`).
 *
 * So the app asks for the role, not the name — a room that renames its control tools (or namespaces them
 * differently) keeps working, and nothing here is written per tool.
 */
import type { NdmspcMcpTool } from "../mcp";

/** The roles a platform control tool may declare. */
export type NdmspcControlRole =
  | "group"
  | "session"
  | "state"
  | "heartbeat"
  | "health"
  | "macro"
  | "warmup"
  | "empty";

/**
 * The tool that plays a control role, by its name — what {@link NdmspcRoomSession.invoke} takes.
 *
 * A room that publishes no roles yet (an older build) falls back to the role's own name, which is what
 * those rooms called the tool; that keeps a mixed deployment working rather than failing the call.
 */
export function controlToolName(tools: NdmspcMcpTool[], role: NdmspcControlRole): string {
  const named = tools.find((tool) => tool.control === role);
  return named === undefined ? role : named.name;
}
