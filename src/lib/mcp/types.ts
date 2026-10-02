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
