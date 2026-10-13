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
import { useEffect, useSyncExternalStore, useState } from "react";

import { HelpCircle, ListChecks, Maximize2, Minimize2, Save, Trash2 } from "lucide-react";

import {
  getCombinationState,
  saveCombinationState,
  setView,
  subscribeCombinationState,
} from "../../explorer/state";
import { getAutoSave, setAutoSave, subscribeAutoSave } from "../../explorer/autosave";
import { notify } from "../../notifications";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcToolsView } from "../../tools";
import { groupTools } from "../../tools";
import { cn } from "../../utils";
import NdmspcExplorer from "../NdmspcExplorer";
import CpuChip from "../NdmspcRoom/CpuChip";
import MemoryChip from "../NdmspcRoom/MemoryChip";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { NdmspcGroupTools, NdmspcMcpTools } from ".";

/** How long a change must settle before auto-save writes it: long enough to gather a burst of edits
 *  (dragging a pad, typing a value), short enough that a reload a moment later still finds it. */
const AUTO_SAVE_DELAY_MS = 800;

export interface NdmspcRoomPaneProps {
  /** The `/api` URL the tools panel talks to; the Explorer uses the session instead. */
  apiUrl: string;
  /** The room's session — the one websocket the tree, the inspector, the pads and the tools share. */
  session: NdmspcRoomSession;
  /** How the tools panel lists tools: grouped by name prefix (the default), or flat. */
  toolsView?: NdmspcToolsView;
  /** Whether the session may only read: the Explorer offers no writing action. */
  readOnly?: boolean;
  /**
   * A newer image than this room runs, when the router reports one: the toolbar marks it, so a viewer
   * knows the room is behind without opening the rooms view. `follow` is the room's own answer about what
   * it does next - a room that follows moves to it when it is next entered, and a locked one waits to be
   * asked, which the mark's wording says.
   */
  update?: { follow: boolean; busy?: boolean; error?: string };
  /**
   * Roll this room onto the newer image, asked for from the mark itself. Absent when the link may not write:
   * a read-only viewer sees the mark (there is an update) but has no way to make it.
   */
  onUpdateRoom?: () => void;
  /** The tool group the room is looking at, held by the room (see `NdmspcRoom`). */
  group?: string;
  /** Called with the chosen group's name, by whichever view changed it. */
  onGroupChange?: (name: string) => void;
  /** Called with a session id when the room's active session (open file) is changed. */
  onSessionChange?: (id: string) => void;
  /** What the pads pane says when it has nothing to show. */
  padsEmpty?: ReactNode;
  /** What the selector calls the tools view. */
  toolsLabel?: string;
  /** What the selector calls the analysis view. */
  explorerLabel?: string;
  /** Opens the room's server info; the memory chip uses it to explain a reading that is not ok. */
  onOpenInfo?: () => void;
  /** Called with a tool's full name when the user picks one, to start its guided tour (the first of the
   *  tours it offers — the tools list names tools, not tours). */
  onToolTour?: (tool: string, index: number) => void;
  /**
   * Opens Help (the room walkthrough and the tool reference) — offered as a `?` beside the group, so
   * what the room is looking at is where what it is looking at is explained.
   */
  onHelp?: () => void;
  /**
   * Deletes a session — the open file and every step under it — offered as an icon beside Help. Called
   * with the shown group's session id. Omitted in a read-only room, which has nothing to clear.
   */
  onClearSession?: (id: string) => void;
  className?: string;
}

export default function NdmspcRoomPane({
  apiUrl,
  session,
  toolsView = "group",
  readOnly = false,
  group,
  onGroupChange,
  onSessionChange,
  padsEmpty,
  toolsLabel = "Tools",
  explorerLabel = "Explorer",
  onOpenInfo,
  onToolTour,
  onHelp,
  onClearSession,
  className,
}: NdmspcRoomPaneProps) {
  // The group is the room's (see `NdmspcRoom`); which groups exist is read from the session's tools, so
  // the choice can sit beside the view choice rather than inside one of the views.
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  // The combination state holds the shown view and the tour's focus. While a tour has a step open the
  // Explorer is the view (a step is configured and run there); otherwise it is the user's own choice.
  const combination = useSyncExternalStore(
    subscribeCombinationState,
    getCombinationState,
    getCombinationState,
  );
  // Auto-save: shortly after a change settles, write the working state to this browser - so a reload
  // does not lose it, and leaving never has to ask. Off, saving is the Save button's, and the leave
  // dialog asks before dropping anything.
  const autoSave = useSyncExternalStore(subscribeAutoSave, getAutoSave, getAutoSave);
  useEffect(() => {
    if (!autoSave || !combination.dirty) return;
    const timer = window.setTimeout(() => saveCombinationState(), AUTO_SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoSave, combination]);
  const view = combination.focus !== null ? "explorer" : combination.view;
  const groups = groupTools(state.tools);
  // The group is the room's own choice; until one is made the first group is shown, so the picker and
  // the view always name the same thing and neither moves on its own.
  const selected = group === undefined || group === "" ? (groups[0]?.name ?? "") : group;
  // The sessions the shown group has: a room can hold several browsers or analyses at once, and shares
  // one active session.
  const sessions = state.sessions.filter((one) => one.group === selected);
  // The session the clear button clears: the room's active one when it belongs to the shown group,
  // else the group's first - the same one the picker opens on.
  const currentSession = sessions.find((one) => one.id === state.activeSession) ?? sessions[0];
  /** The run dialog ("Running Workspace"): at this level so a combination can be run from the room bar,
   *  whichever view is showing. The dialog itself stays in the Explorer, where the picked branch lives. */
  const [runOpen, setRunOpen] = useState(false);
  /** Whether the room's work has the window to itself, the room's own chrome put away. */
  const [fullscreen, setFullscreen] = useState(false);
  // Escape leaves it, the way it leaves anything else that takes the screen; the listener is only there
  // while it is up.
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // A group with no session is not given one on its own: the Explorer offers a **Create new session**
  // button instead, so starting one is the user's (deliberate) act — the point of the session step.

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        // Full screen is this row and everything under it, filling the window over the room's own chrome
        // - the same gesture as giving the pads the view.
        fullscreen && "fixed inset-0 z-50 bg-background p-2",
        className,
      )}
    >
      {/* The room's own view choice, as a select for now — where it belongs once the pane has a layout
          of its own is a decision for later. */}
      <div
        className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1"
        data-tour="room-view"
      >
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

        {/* Which tool the room is looking at, on the same footing as what it is looking at. With a
            single tool there is nothing to choose, so the picker stays out of the way. */}
        {groups.length > 1 && onGroupChange !== undefined ? (
          <span className="inline-flex items-center gap-2" data-tour="room-group">
            <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Tool</span>
            <Select
              items={Object.fromEntries(groups.map((one) => [one.name, one.label]))}
              value={selected}
              // The tool the room is on is the room's own, not this client's: picking one asks the room to
              // move, which a read-only link may not do. The view selector beside it stays live, since which
              // pane this browser shows is nobody else's business.
              disabled={readOnly}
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
          </span>
        ) : null}
        {/* Help, where the group is chosen: it answers for the group in front of the user — the tours
            those tools declare. */}
        {onHelp === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onHelp}
            title="Help — the tours this group's tools offer"
            aria-label="Help"
            className="h-7 w-7 rounded-sm"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </Button>
        )}

        {/* The group's combinations — the tree and the runner — at the level of the sessions they belong
            to, so they can be opened from the room bar whichever view is showing. */}
        {selected !== "" && sessions.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            disabled={readOnly}
            onClick={() => setRunOpen(true)}
            title={
              readOnly
                ? `The ${selected} combinations — a read-only link may not run them`
                : `The ${selected} combinations: run them from here`
            }
            className="h-7 rounded-sm px-2 text-[10px]"
          >
            <ListChecks className="h-3.5 w-3.5" />
            Combinations
          </Button>
        ) : null}

        {/* Save the room's working state **in this browser**: the branch picked in each session, the steps
            saved forward, the shown view and the pad arrangements. Nothing is sent to the room — it is
            written here, on the button or (with auto-save on) as it changes. A read-only link keeps nothing
            of its own — it follows the room — so it is offered neither the button nor the setting. */}
        {readOnly ? null : (
          <>
            <label
              className="flex items-center gap-1 text-[10px] text-muted-foreground"
              title="Keep this room's state in this browser as it changes — off, the Save button is how it is written"
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={autoSave}
                onChange={(event) => setAutoSave(event.target.checked)}
                aria-label="Save changes automatically"
              />
              <span className="hidden sm:inline">Auto-save</span>
            </label>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => {
                if (saveCombinationState()) notify({ level: "success", title: "Room state saved" });
              }}
              // Nothing to press while auto-save writes for us: the button is how the state is written by
              // hand, and with the setting on there is nothing for it to do.
              disabled={autoSave || !combination.dirty}
              title={
                autoSave
                  ? "Saving automatically in this browser"
                  : "Save this room's state in this browser"
              }
              aria-label="Save the room's state"
              className="h-7 w-7 rounded-sm"
            >
              <Save className="h-3.5 w-3.5" />
            </Button>
          </>
        )}

        {/* Clearing the shown group's session sits **after** Save: the row reads left to right as what the
            room is doing, then what is kept of it, then what would throw that away - and a destructive
            control is not what the eye should land on first. */}
        {onClearSession === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={currentSession === undefined}
            onClick={() => {
              if (currentSession !== undefined) onClearSession(currentSession.id);
            }}
            title="Clear the session — the open file and the steps under it"
            aria-label="Clear the session"
            className="h-7 w-7 rounded-sm"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}

        {/* The row's right end: what the room is using of what it was given — its CPU and its memory,
            both the trigger for the panel that explains them — beside the control that gives the work
            the screen. */}
        <span className="ml-auto flex items-center gap-1.5">
          <CpuChip
            stats={state.stats}
            {...(onOpenInfo === undefined ? {} : { onClick: onOpenInfo })}
          />
          <MemoryChip
            heartbeat={state.heartbeat}
            {...(onOpenInfo === undefined ? {} : { onClick: onOpenInfo })}
          />
          {/* This row is the top of the room's work, so it is where the room's work takes the screen. */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setFullscreen((on) => !on)}
            title={fullscreen ? "Leave full screen (Esc)" : "Full screen"}
            aria-label={fullscreen ? "Leave full screen" : "Full screen"}
            className="h-7 w-7 rounded-sm"
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </span>
      </div>

      {view === "explorer" ? null : toolsView === "group" ? (
        <NdmspcGroupTools
          apiUrl={apiUrl}
          session={session}
          title={toolsLabel}
          {...(group === undefined || group === "" ? {} : { group })}
          {...(onGroupChange === undefined ? {} : { onGroupChange })}
          {...(onToolTour === undefined
            ? {}
            : { onSelectTool: (name: string) => onToolTour(name, 0) })}
        />
      ) : (
        <NdmspcMcpTools
          apiUrl={apiUrl}
          session={session}
          title={toolsLabel}
          {...(onToolTour === undefined
            ? {}
            : { onSelectTool: (name: string) => onToolTour(name, 0) })}
        />
      )}

      <div className={view === "explorer" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <NdmspcExplorer
          session={session}
          title={explorerLabel}
          readOnly={readOnly}
          {...(selected === "" ? {} : { group: selected })}
          {...(onSessionChange === undefined ? {} : { onSessionChange })}
          {...(onToolTour === undefined ? {} : { onToolTour })}
          padsEmpty={padsEmpty}
          runOpen={runOpen}
          onRunClose={() => setRunOpen(false)}
        />
      </div>
    </div>
  );
}
