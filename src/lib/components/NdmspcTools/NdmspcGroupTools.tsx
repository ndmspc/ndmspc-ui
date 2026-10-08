/**
 * NDMSPC UI — `NdmspcGroupTools`.
 *
 * `NdmspcMcpTools`' panel, grouped the NDMSPC way: a tool name is its handler
 * key with `/` written as `_` (`ngnt/open` → `ngnt_open`), so the group is the
 * part before the first `_` and the action is the rest. A group picker chooses
 * which group is listed; tools without a prefix share the `general` group.
 * Within a group the tools are shown as a dependency tree — a tool hangs under
 * the tool its `dependsOn` says it needs first.
 *
 * Like `NdmspcMcpTools` it works standalone (`mode="http"` or its own websocket)
 * or from a session a room hands it.
 */
import ToolsPane from "./ToolsPane";
import ToolsSource from "./ToolsSource";
import type { NdmspcToolsBaseProps } from "./ToolsSource";

export interface NdmspcGroupToolsProps extends NdmspcToolsBaseProps {
  /** Group selected on first render, by name (e.g. `ngnt`). Defaults to the first. */
  defaultGroup?: string;
  /** Groups to offer, in this order. All of the room's groups when unset. */
  groups?: string[];
  /** The group to show, held by the caller (a room holds one across its views); own when unset. */
  group?: string;
  /** Called with the chosen group's name. */
  onGroupChange?: (name: string) => void;
  /** Tool selected on first render, by full name (e.g. `ngnt_open`). */
  defaultTool?: string;
  /** Called with a tool's full name when the user picks one (to start its guided tour, say). */
  onSelectTool?: (name: string) => void;
}

export default function NdmspcGroupTools({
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
  defaultGroup,
  groups,
  group,
  onGroupChange,
  defaultTool,
  onSelectTool,
  className,
}: NdmspcGroupToolsProps) {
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
          view="group"
          title={title}
          showRefresh={showRefresh ?? session === undefined}
          defaultGroup={defaultGroup}
          groups={groups}
          group={group}
          onGroupChange={onGroupChange}
          defaultTool={defaultTool}
          onSelectTool={onSelectTool}
          className={className}
        />
      )}
    </ToolsSource>
  );
}
