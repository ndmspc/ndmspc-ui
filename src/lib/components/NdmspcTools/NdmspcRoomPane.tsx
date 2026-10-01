/**
 * NDMSPC UI — `NdmspcRoomPane`.
 *
 * What a room shows under its header, in one place: the **view** select (the tools, or the analysis)
 * and the two views themselves. It is deliberately thin — a selector, the tools panel and the
 * Explorer, nothing else — so how a room is laid out can be decided on its own later.
 *
 * The Explorer is kept **mounted and hidden** while the tools are shown, because it follows the room's
 * stream: unmounting it would throw away what it holds and miss a drawing that arrives meanwhile,
 * while the tools panel is mounted on demand (it fetches its list when it appears).
 */
import type { ReactNode } from "react";
import { useSyncExternalStore, useState } from "react";

import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcToolsView } from "../../tools";
import { groupTools } from "../../tools";
import { cn } from "../../utils";
import NdmspcExplorer from "../NdmspcExplorer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { NdmspcGroupTools, NdmspcMcpTools } from ".";

export interface NdmspcRoomPaneProps {
  /** The `/api` URL the tools panel talks to; the Explorer uses the session instead. */
  apiUrl: string;
  /** The room's session — the one websocket the tree, the inspector, the pads and the tools share. */
  session: NdmspcRoomSession;
  /** How the tools panel lists tools: grouped by name prefix (the default), or flat. */
  toolsView?: NdmspcToolsView;
  /** Whether the session may only read: the Explorer offers no writing action. */
  readOnly?: boolean;
  /** The tool group the room is looking at, held by the room (see `NdmspcRoom`). */
  group?: string;
  /** Called with the chosen group's name, by whichever view changed it. */
  onGroupChange?: (name: string) => void;
  /** Where the pads pane remembers its grid. */
  storageKey?: string;
  /** What the pads pane says when it has nothing to show. */
  padsEmpty?: ReactNode;
  /** What the selector calls the tools view. */
  toolsLabel?: string;
  /** What the selector calls the analysis view. */
  explorerLabel?: string;
  className?: string;
}

export default function NdmspcRoomPane({
  apiUrl,
  session,
  toolsView = "group",
  readOnly = false,
  group,
  onGroupChange,
  storageKey,
  padsEmpty,
  toolsLabel = "Tools",
  explorerLabel = "Explorer",
  className,
}: NdmspcRoomPaneProps) {
  const [view, setView] = useState<"tools" | "explorer">("explorer");
  // The group is the room's (see `NdmspcRoom`); which groups exist is read from the session's tools, so
  // the choice can sit beside the view choice rather than inside one of the views.
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const groups = groupTools(state.tools);
  // The group is the room's own choice; until one is made the first group is shown, so the picker and
  // the view always name the same thing and neither moves on its own.
  const selected = group === undefined || group === "" ? (groups[0]?.name ?? "") : group;

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {/* The room's own view choice, as a select for now — where it belongs once the pane has a layout
          of its own is a decision for later. */}
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase">View</span>
        <Select
          items={{ tools: toolsLabel, explorer: explorerLabel }}
          value={view}
          onValueChange={(next: string | null) => {
            if (next === "tools" || next === "explorer") setView(next);
          }}
        >
          <SelectTrigger className="h-7 w-36 rounded-sm border-none bg-muted/30 px-2 text-[10px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="tools" label={toolsLabel} className="text-[10px]">
              {toolsLabel}
            </SelectItem>
            <SelectItem value="explorer" label={explorerLabel} className="text-[10px]">
              {explorerLabel}
            </SelectItem>
          </SelectContent>
        </Select>

        {/* Which pipeline the room is looking at, on the same footing as what it is looking at. With a
            single group there is nothing to choose, so the picker stays out of the way. */}
        {groups.length > 1 && onGroupChange !== undefined ? (
          <>
            <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Group</span>
            <Select
              items={Object.fromEntries(groups.map((one) => [one.name, one.label]))}
              value={selected}
              onValueChange={(next: string | null) => {
                if (next !== null) onGroupChange(next);
              }}
            >
              <SelectTrigger className="h-7 w-36 rounded-sm border-none bg-muted/30 px-2 text-[10px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {groups.map((one) => (
                  <SelectItem
                    key={one.name}
                    value={one.name}
                    label={one.label}
                    className="text-[10px]"
                  >
                    {one.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        ) : null}
      </div>

      {view === "explorer" ? null : toolsView === "group" ? (
        <NdmspcGroupTools
          apiUrl={apiUrl}
          session={session}
          title={toolsLabel}
          {...(group === undefined || group === "" ? {} : { group })}
          {...(onGroupChange === undefined ? {} : { onGroupChange })}
        />
      ) : (
        <NdmspcMcpTools apiUrl={apiUrl} session={session} title={toolsLabel} />
      )}

      <div className={view === "explorer" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <NdmspcExplorer
          session={session}
          title={explorerLabel}
          readOnly={readOnly}
          {...(selected === "" ? {} : { group: selected })}
          storageKey={storageKey}
          padsEmpty={padsEmpty}
        />
      </div>
    </div>
  );
}
