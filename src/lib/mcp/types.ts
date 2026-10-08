/**
 * NDMSPC UI — MCP client types.
 *
 * The subset of the Model Context Protocol the room UI needs: list the tools a
 * room exposes and call one. See `ndmspc/http/mcp/NMcpServer.h`.
 */

/** One tool as returned by `tools/list`. */
export interface NdmspcMcpTool {
  /** Tool name: the handler key with `/` replaced by `_` (`ngnt/open` → `ngnt_open`). */
  name: string;
  /** Description shown to a user/model (possibly the generic fallback). */
  description: string;
  /** JSON Schema of the tool's arguments (the workspace inspector schema). */
  inputSchema: Record<string, unknown>;
  /** Optional MCP title. */
  title?: string;
  /**
   * Actions that must have run before this tool, as the server publishes them under
   * `_meta["ndmspc.io/dependsOn"]` (handler keys, e.g. `ngnt/open`). The server refuses a
   * call whose prerequisite has not run, and lists the tools in this order.
   */
  dependsOn?: string[];
  /**
   * Whether the step is run with a Run button; `false` for a tool that works through its own form
   * instead (`_meta["ndmspc.io/run"]: false`, e.g. `browse`, whose tree draws an object on a click).
   * Absent means run, which is what almost every step is.
   */
  runButton?: boolean;
  /**
   * A guided tour the tool declares (`_meta["ndmspc.io/tutorial"]`): what it is, in the tool's own
   * words, and the steps to walk. Absent means the tool offers no tour.
   */
  tutorial?: NdmspcTutorial;
}

/**
 * A tool's guided tour: its name and what it does, plus the steps. A client offers the tour by its name
 * and description — so a tour of a tool is listed by what it does, not by the tool's own name.
 */
export interface NdmspcTutorial {
  /** What the tour is called (e.g. "Browse a ROOT file"). */
  name: string;
  /** What it does, in the tool's own words. */
  description: string;
  /** The steps to walk, in order. */
  steps: NdmspcTutorialStep[];
}

/** One step of a tool's declared tutorial: an action to open, or a surface to show. */
export interface NdmspcTutorialStep {
  /** The action to open, as a handler key (`browser/open`). Omitted on a step that only shows a surface. */
  action?: string;
  /** The arguments to fill its form with. Omitted: the room's live defaults are used. */
  params?: Record<string, unknown>;
  /**
   * An object to click, by its tree-node id (`hpx`), for a step whose form is a tree: the client points
   * at that node and the user clicks it (a click is what draws it), rather than pressing Save & Run.
   */
  click?: string;
  /**
   * A tree node to expand (a directory or a TTree), by its id: the client points at its expander and
   * moves on once its children appear. Lets a tour open a directory and then draw what is in it.
   */
  expand?: string;
  /**
   * A surface to show instead of an action: `pads`, where what a tool draws appears. Lets a tour end
   * on the result.
   */
  show?: string;
  /** The card's own text for this step, when the tool wants to say more than the default. */
  body?: string;
}

/** Result of `tools/call`: the handler's `payload` envelope (failures throw). */
export interface NdmspcMcpToolResult<T = unknown> {
  payload: T;
}

/** Options for {@link NdmspcMcpClient}. */
export interface NdmspcMcpClientOptions {
  /**
   * Room API base URL (e.g. `http://localhost:8080/api`). A full `.../api/mcp`
   * endpoint is accepted too and used as-is.
   */
  baseUrl: string;
  /** Supplies the `Authorization` header (from the auth service). */
  getAuthHeaders?: () => Record<string, string>;
  /** `fetch` implementation; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Request timeout in milliseconds. Defaults to five minutes — an action can take minutes. */
  timeoutMs?: number;
  /** `fetch` credentials mode. Defaults to `"same-origin"`. */
  credentials?: RequestCredentials;
}
