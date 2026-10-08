/**
 * NDMSPC UI — `NdmspcMcpTools`.
 *
 * The room's MCP tools as a flat list, with the invoke form beside it. One
 * component, usable anywhere it is given a way to reach a room:
 *
 *   - inside `NdmspcRoom`, handed the session that is already connected (the
 *     default in a room — no second websocket);
 *   - on its own, opening its own websocket (`mode="ws"`, the default); or
 *   - against the room's MCP endpoint over HTTP (`mode="http"`), no socket at all.
 *
 * `NdmspcGroupTools` is the same panel grouped by tool-name prefix.
 */
import ToolsPane from "./ToolsPane";
import ToolsSource from "./ToolsSource";
import type { NdmspcToolsBaseProps } from "./ToolsSource";

export interface NdmspcMcpToolsProps extends NdmspcToolsBaseProps {
  /** Tool selected on first render, by full name (e.g. `ngnt_open`). */
  defaultTool?: string;
  /** Called with a tool's full name when the user picks one (to start its guided tour, say). */
  onSelectTool?: (name: string) => void;
}

export default function NdmspcMcpTools({
  apiUrl,
  mode,
  session,
  wsUrl,
  room,
  token,
  bearerToken,
  getAuthHeaders,
  handlers,
  fetchImpl,
  title = "Tools",
  showRefresh,
  defaultTool,
  onSelectTool,
  className,
}: NdmspcMcpToolsProps) {
  return (
    <ToolsSource
      apiUrl={apiUrl}
      mode={mode}
      session={session}
      wsUrl={wsUrl}
      room={room}
      token={token}
      bearerToken={bearerToken}
      getAuthHeaders={getAuthHeaders}
      handlers={handlers}
      fetchImpl={fetchImpl}
    >
      {(api) => (
        <ToolsPane
          api={api}
          view="mcp"
          title={title}
          showRefresh={showRefresh ?? session === undefined}
          defaultTool={defaultTool}
          onSelectTool={onSelectTool}
          className={className}
        />
      )}
    </ToolsSource>
  );
}
