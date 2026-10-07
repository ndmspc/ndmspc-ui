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
import { useEffect, useRef, useSyncExternalStore, useState } from "react";

import { ListChecks, Maximize2, Minimize2, Pencil, Trash2 } from "lucide-react";

import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcToolsView } from "../../tools";
import { groupTools } from "../../tools";
import { cn } from "../../utils";
import NdmspcExplorer from "../NdmspcExplorer";
import CpuChip from "../NdmspcRoom/CpuChip";
import MemoryChip from "../NdmspcRoom/MemoryChip";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import NdmspcSessionDialog from "./NdmspcSessionDialog";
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
  /** Called with a session id when the room's active session (open file) is changed. */
  onSessionChange?: (id: string) => void;
  /** Called with a session id and a new name when the active session is renamed. */
  onSessionRename?: (id: string, name: string) => void;
  /** Called with a tool group and a name when the room should start a fresh session for it. */
  onSessionNew?: (group: string, name: string) => void;
  /** Called with a session and the action it started with when the room should delete it. */
  onSessionDelete?: (id: string, action: string) => void;
  /** Where the pads pane remembers its grid. */
  storageKey?: string;
  /** What the pads pane says when it has nothing to show. */
  padsEmpty?: ReactNode;
  /** What the selector calls the tools view. */
  toolsLabel?: string;
  /** What the selector calls the analysis view. */
  explorerLabel?: string;
  /** Opens the room's server info; the memory chip uses it to explain a reading that is not ok. */
  onOpenInfo?: () => void;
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
  onSessionRename,
  onSessionNew,
  onSessionDelete,
  storageKey,
  padsEmpty,
  toolsLabel = "Tools",
  explorerLabel = "Explorer",
  onOpenInfo,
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
  // The sessions the shown group has: a room can hold several browsers or analyses at once, and shares
  // one active session.
  const sessions = state.sessions.filter((one) => one.group === selected);
  // The session the room is on, while it belongs to the group being shown: the room has one active
  // session, and it may be another group's.
  const activeSessionId = sessions.some((one) => one.id === state.activeSession)
    ? state.activeSession
    : "";
  // What the room calls the session it is on, and the name a new one would be given: the room, and
  // which of its sessions this would be (the same name the server would derive, so confirming is a
  // no-op and typing replaces it).
  const activeName = sessions.find((one) => one.id === activeSessionId)?.label ?? "";
  const activeHash = sessions.find((one) => one.id === activeSessionId)?.hash ?? "";
  // The action a session was started with: deleting it is deleting that step, which is how its file and
  // everything under it are closed (the tool's own DELETE does that).
  const activeAction =
    state.combinations?.roots.find((one) => one.id === activeSessionId)?.action ?? "";
  const nextName = `${selected} ${sessions.length + 1}`;
  // Naming is one dialog in two modes: starting a session, or editing the name of the one the room is
  // on.
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  /** The run dialog ("Running Workspace"): at this level so a combination can be run from the room bar,
   *  whichever view is showing. The dialog itself stays in the Explorer, where the picked branch lives. */
  const [runOpen, setRunOpen] = useState(false);
  /** Deleting from the bar asks first, in the bar: it takes the session and everything done in it. */
  const [deleting, setDeleting] = useState(false);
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

  // A group is shown on the room's own session when it has one, and is only given a new one when it has
  // none: a room left with "browser 1" is rejoined on it, not shadowed by a "browser 2". The room's list
  // arrives in the join frame, so the decision waits for `sessionsKnown` — `sessions` is empty both
  // before the room has said and when it holds none, and starting one on the former is what made the
  // duplicate. Once per group while this view lives; the room keeps the session, so a client that joins
  // later finds it already there.
  const started = useRef<Set<string>>(new Set());
  const ready = state.phase === "ready";
  const sessionsKnown = state.sessionsKnown;
  useEffect(() => {
    if (!ready || !sessionsKnown || selected === "" || sessions.length > 0) return;
    if (onSessionNew === undefined || started.current.has(selected)) return;
    started.current.add(selected);
    onSessionNew(selected, "");
  }, [ready, sessionsKnown, selected, sessions.length, onSessionNew]);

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

        {/* Which session of that group the room is on: several can be live at once (several browsers,
            several analyses) and the room shares one, so this is told to the server and every client
            follows it. Always on the bar — with a single session there is nothing to choose, but the
            name is what says which session is in front of you. */}
        {onSessionChange !== undefined && selected !== "" ? (
          <>
            <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
              Session
            </span>
            {/* Nothing to pick yet: the session is being started for the room, and this is the name it
                carries - the room names it, nobody has to. */}
            {sessions.length === 0 ? (
              <span className="px-2 text-[10px] text-muted-foreground">{nextName}</span>
            ) : (
              <>
                <Select
                  items={Object.fromEntries(sessions.map((one) => [one.id, one.label || one.id]))}
                  value={activeSessionId}
                  onValueChange={(next: string | null) => {
                    if (next !== null) onSessionChange(next);
                  }}
                >
                  <SelectTrigger className="h-7 w-36 rounded-sm border-none bg-muted/30 px-2 text-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sessions.map((one) => (
                      <SelectItem
                        key={one.id}
                        value={one.id}
                        label={one.label || one.id}
                        className="text-[10px]"
                      >
                        {one.label || one.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* What the room calls it: set in the dialog, never typed straight into the bar — a
                    rename is a deliberate act, and there is one place it happens. */}
                {onSessionRename !== undefined && activeSessionId !== "" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setNaming("rename")}
                    title={`Edit this session (${activeName})`}
                    aria-label="Edit session"
                    className="h-7 w-7 rounded-sm"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                ) : null}

                {/* And the session itself can go, next to the pencil: asked once here rather than only
                    inside the dialog, so it is not a hunt. */}
                {onSessionDelete !== undefined && activeAction !== "" && activeSessionId !== "" ? (
                  deleting ? (
                    <>
                      <span className="text-[10px] text-muted-foreground">
                        Delete &ldquo;{activeName}&rdquo;?
                      </span>
                      <Button
                        type="button"
                        variant="destructive"
                        onClick={() => {
                          onSessionDelete(activeSessionId, activeAction);
                          setDeleting(false);
                        }}
                        className="h-7 rounded-sm px-2 text-[10px]"
                      >
                        Delete
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setDeleting(false)}
                        className="h-7 rounded-sm px-2 text-[10px]"
                      >
                        Keep
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleting(true)}
                      title={`Delete this session (${activeName})`}
                      aria-label="Delete session"
                      className="h-7 w-7 rounded-sm text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )
                ) : null}
              </>
            )}
          </>
        ) : null}

        {/* Another session of the shown group, once it has one: the room makes it, names it and everyone
            follows. Its first step is ready with the tool's defaults, and running it fills this session
            rather than starting another — so the same file in two sessions stays two sessions. */}
        {onSessionNew !== undefined && selected !== "" && sessions.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setNaming("new")}
            title={`Start a new ${selected} session`}
            className="h-7 rounded-sm px-2 text-[10px]"
          >
            + New
          </Button>
        ) : null}

        {/* The group's combinations — the tree and the runner — at the level of the sessions they belong
            to, so they can be opened from the room bar whichever view is showing. */}
        {selected !== "" && sessions.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setRunOpen(true)}
            title={`The ${selected} combinations: run them from here`}
            className="h-7 rounded-sm px-2 text-[10px]"
          >
            <ListChecks className="h-3.5 w-3.5" />
            Combinations
          </Button>
        ) : null}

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

      {naming === "rename" && activeSessionId !== "" && onSessionRename !== undefined ? (
        <NdmspcSessionDialog
          mode="rename"
          group={selected}
          name={activeName}
          hash={activeHash}
          onClose={() => setNaming(null)}
          onSubmit={(name) => onSessionRename(activeSessionId, name)}
          {...(onSessionDelete === undefined || activeAction === ""
            ? {}
            : { onDelete: () => onSessionDelete(activeSessionId, activeAction) })}
        />
      ) : null}

      {naming === "new" && onSessionNew !== undefined ? (
        <NdmspcSessionDialog
          mode="new"
          group={selected}
          name={nextName}
          onClose={() => setNaming(null)}
          onSubmit={(name) => onSessionNew(selected, name)}
        />
      ) : null}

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
          runOpen={runOpen}
          onRunClose={() => setRunOpen(false)}
        />
      </div>
    </div>
  );
}
