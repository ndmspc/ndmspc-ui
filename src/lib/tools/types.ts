/**
 * NDMSPC UI — tool panel types.
 *
 * The words the tool components share: how a panel reaches a room (mode), which
 * list it shows (view), how the tools are grouped, and the transport-agnostic
 * contract (`NdmspcToolsSource`) a websocket session and the HTTP MCP store both
 * satisfy.
 */
import type { NdmspcMcpTool } from "../mcp";

/** How a tool panel reaches the room it lists tools from. */
export type NdmspcToolsMode = "ws" | "http";

/** Which tool list a panel shows. */
export type NdmspcToolsView = "mcp" | "group";

/**
 * Where a tool source stands with the transport it lists over.
 *
 * `opening` is the one a panel has to wait through: a room scaled to zero takes a
 * while to answer a websocket, and the tools arrive only once it is up.
 */
export type NdmspcToolsStatus = "idle" | "opening" | "ready";

/** One tool within its group: the tool plus the name it has under that group. */
export interface NdmspcToolEntry {
  /** The tool as `tools/list` reported it. */
  tool: NdmspcMcpTool;
  /** The tool's name after its group prefix (`ngnt_open` → `open`). */
  action: string;
}

/** Tools sharing a name prefix (`ngnt_open`, `ngnt_map` → `ngnt`). */
export interface NdmspcToolGroup {
  /** The prefix itself; empty for tools whose name has none. */
  name: string;
  /** What the picker shows (`name`, or the ungrouped label). */
  label: string;
  /** The group's tools, in the order the server listed them (its dependency order). */
  tools: NdmspcToolEntry[];
}

/** One tool in a group's dependency tree: the tool and the tools that depend on it. */
export interface NdmspcToolNode {
  /** The tool and the name it has under its group. */
  entry: NdmspcToolEntry;
  /** Tools whose declared prerequisite is this one, in the order the server listed them. */
  children: NdmspcToolNode[];
}

/** What a tool panel needs from whatever transports it. */
export interface NdmspcToolsSource {
  /** Tools the source last listed. */
  tools: NdmspcMcpTool[];
  /** Whether a listing is in flight. */
  toolsLoading: boolean;
  /** Last listing failure; empty when none. */
  toolsError: string;
  /**
   * Why there is no list to fetch, when the cause is the source rather than the
   * room — a read-only link cannot list tools at all. Empty when the list is
   * simply what the room reported.
   */
  toolsHint: string;
  /**
   * Where the transport stands: `idle` (nothing opened yet), `opening` (being
   * opened — a room that had scaled to zero is starting up), or `ready`. Only
   * `ready` can list or invoke.
   */
  status: NdmspcToolsStatus;
  /** Lists the tools again. */
  refresh: () => void;
  /**
   * Asks the room to load the macro behind one tool, without running it (`ndmspc/warmup`).
   *
   * A tool's macro loads the first time the tool is used, so that first use pays for the load. A
   * view that knows which tool its user just picked asks for it here instead, while nothing is
   * waiting on an answer — the tool's own form is then ready when the user presses Run. Best effort
   * and silent: a source that cannot warm (an older server, a transport that is down) leaves the
   * tool to load on its first call, as it always did.
   */
  warm: (name: string) => Promise<void>;
  /** Invokes a tool by its full name (`ngnt_open`). */
  invoke: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
}
