/**
 * NDMSPC UI — `NdmspcExplorer`.
 *
 * The analysis view: the room's one websocket, in two panes.
 *
 * - **Combination** — the picked branch as a stack of elements, one per level, each carrying its own
 *   arguments and a list of the configurations that already exist at that level (see
 *   `NdmspcCombinationEditor`). This replaced the separate tree and inspector panes: the tree's levels
 *   are exactly those lists.
 * - **Pads** — what the analysis draws, wired to the same session, so a Run lands in sight.
 *
 * The Explorer's job here is only to decide **which group and which session** are shown (both the room's
 * own, pushed by the server) and to hand those to the pane. Everything the pane is *doing* — the picked
 * branch, the steps saved forward, the tour's focus — lives in the shared combination state, keyed by
 * that scope, so the pane, the Combinations dialog and the tour cannot disagree. The pane is mounted with
 * a `key` of its scope, so changing group or session remounts it and no local state is carried over.
 *
 * Ported in spirit from the legacy `app_old` Inspector + workspace rail, reworked around the server's
 * combination tree.
 */
import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useSyncExternalStore, useState } from "react";
import type { ReactNode } from "react";

import { groupOfAction, shownGroupOf } from "../../explorer/group";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import { groupTools } from "../../tools";
import { tourLabelOf } from "../../tour";
import { cn } from "../../utils";
import NdmspcActionDialog from "../NdmspcDialog/NdmspcActionDialog";
import NdmspcPadView from "../NdmspcPadView";
import { Button } from "../ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/resizable";
import NdmspcCombinationEditor from "./NdmspcCombinationEditor";
import { WorkAreaContext } from "../common/workArea";

/** What counts as a narrow screen: two panes side by side do not fit, so the Explorer stacks them. */
const NARROW_QUERY = "(max-width: 768px)";

export interface NdmspcExplorerProps {
  /** The room session whose `ngnt` frames carry the combination tree. */
  session: NdmspcRoomSession;
  /** Heading above the combination. */
  title?: string;
  /**
   * Whether the link this session was opened with may only read. A read-only room refuses every
   * writing action, so the Explorer offers none — it says so rather than letting a form fail. The
   * room knows this (its access level); the session alone cannot tell.
   */
  readOnly?: boolean;
  /**
   * The tool group to show, held by the caller (a room holds one across its views, and the picker sits
   * in the pane above this one). The Explorer keeps its own when this is unset, so it stays usable on
   * its own.
   */
  group?: string;
  /** What the pads pane says when it has nothing to show. */
  padsEmpty?: ReactNode;
  /** Called with a session id to switch the room to it (shared — every client follows). */
  onSessionChange?: (id: string) => void;
  /** Starts a tool's tour; the no-session view lists the group's tools with a Tour each. */
  onToolTour?: (tool: string) => void;
  /**
   * Whether the run dialog is open, when the caller (the room bar) owns that. Without one the pane keeps
   * its own — the dialog is the same either way; this is only who holds the open state.
   */
  runOpen?: boolean;
  /** Called when the run dialog asks to close. */
  onRunClose?: () => void;
  className?: string;
}

export default function NdmspcExplorer({
  session,
  title = "Combination",
  readOnly = false,
  group,
  padsEmpty,
  onSessionChange,
  onToolTour,
  runOpen,
  onRunClose,
  className,
}: NdmspcExplorerProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  /** Whether the pads have the view to themselves, the pane beside them hidden. */
  const [focusPads, setFocusPads] = useState(false);
  /** The box the panes render in, which is the scope a dialog opened here belongs to (see workArea). */
  const [workArea, setWorkArea] = useState<HTMLDivElement | null>(null);
  /** Whether the screen is too narrow for the two panes to sit side by side (see the layout below). */
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  // Actions are grouped the way the tools view groups them, and one group is shown at a time: the
  // caller's choice, else the first group the room declares. One rule, in the helper, so the pane's
  // picker and the view below it cannot disagree about which group is being shown.
  const groups = groupTools(state.tools);
  const activeGroup = shownGroupOf(groups, { explicit: group });
  const scoped =
    groups.find((one) => one.name === activeGroup)?.tools.map((entry) => entry.tool) ?? [];

  // Only this group's combinations: the room's tree holds every group's, and a step this group's tools
  // cannot describe is not one to show here.
  const roots = (state.combinations?.roots ?? []).filter(
    (one) => groupOfAction(one.action) === activeGroup,
  );
  // The session the pane shows: the room's active session while it belongs to this group, else the
  // group's first root. One session per group is shown at a time, and which one is the room's own choice
  // (shared across clients), so the pane follows it rather than keeping a pick of its own.
  const active = state.combinations?.active ?? [];
  const shownSession =
    state.sessions.find((one) => one.id === state.activeSession && one.group === activeGroup)?.id ??
    roots[0]?.id ??
    "";
  // The live defaults a step's form starts from. The session's own schema is the one that belongs to it
  // (two sessions of a tool publish the same short key), so it wins; a session that has not run yet has
  // none, and the group's is the room's current default for it. Never a third key — and never the `""`
  // key, which a frame that names no group or session lands under: reading it hands one tool's last
  // action to another (the browser's file appearing as the default for an `ngnt` open).
  const workspace =
    (shownSession === "" ? undefined : state.workspaces[shownSession]) ??
    (activeGroup === "" ? undefined : state.workspaces[activeGroup]) ??
    null;
  // The room's open sessions for this group: every one is live, so the run dialog can read each as
  // "on server" rather than only the room's one active chain.
  const liveSessions = state.sessions
    .filter((one) => one.group === activeGroup)
    .map((one) => one.id);
  /** The scope the pane is mounted for: a change here remounts it, so no local state is carried over. */
  const scopeKey = `${activeGroup}:${shownSession}`;

  // With no session for the shown group yet, the pane says so in its Session element and offers the
  // group's guided tours below — each listed by what it does (its own name and description) rather than
  // by a tool's name, since a tour is a way in without a session.
  const noSession = activeGroup !== "" && !state.sessions.some((one) => one.group === activeGroup);
  const groupTours = scoped.filter((tool) => (tool.tutorial?.steps.length ?? 0) > 0);
  // The combination pane reads as one combination whose **first level is the session itself**: the root
  // step's picker is the room's sessions and its Delete closes one. With no session yet the pane shows the
  // fresh root form — filling it in and running it is how a session starts. Nothing here names a tool, so
  // the browser and `ngnt` read the same way.
  const combinationPane = (
    <div className="flex min-h-0 flex-1 flex-col">
      <NdmspcCombinationEditor
        // The pane's scope is its identity: a different group or session is a different pane, so React
        // remounts it and nothing typed into the old one can leak into the new one.
        key={scopeKey}
        session={session}
        title={title}
        tools={scoped}
        group={activeGroup}
        toolsLoading={state.toolsLoading}
        toolsError={state.toolsError}
        toolsHint={state.toolsHint}
        workspace={workspace}
        readOnly={readOnly}
        roots={roots}
        active={active}
        {...(shownSession === "" ? {} : { sessionId: shownSession })}
        {...(liveSessions.length === 0 ? {} : { sessionIds: liveSessions })}
        {...(onSessionChange === undefined ? {} : { onSessionChange })}
        {...(runOpen === undefined ? {} : { runOpen })}
        {...(onRunClose === undefined ? {} : { onRunClose })}
      />
      {/* A group with no session yet still offers its guided tours, under the form that starts one. */}
      {noSession && groupTours.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto border-t border-border p-4">
          {groupTours.map((tool) => (
            <div key={tool.name} className="flex items-start gap-2 text-[11px]">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{tourLabelOf(tool)}</p>
                {tool.tutorial?.description === undefined ||
                tool.tutorial.description === "" ? null : (
                  <p className="leading-4 text-muted-foreground">{tool.tutorial.description}</p>
                )}
              </div>
              {onToolTour === undefined ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="ml-auto shrink-0"
                  title="It walks you through this, a step at a time"
                  onClick={() => onToolTour(tool.name)}
                >
                  Start the tour
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );

  // The drawing the rest of the view is about: the same panel a room shows on its own, fed by the same
  // session, so a Run is visible where it was started.
  const padsPane = (
    <div className="flex h-full min-h-0 flex-col" data-tour="room-pads">
      {/* The pane's name and its focus button are the pads' *toolbar's* own leading, so there is one row
          rather than two. A narrow screen folds that toolbar away and shows the leading itself (see the
          pads view), and the empty view has no toolbar, so it leads with it too. */}
      <NdmspcPadView
        leading={
          <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Pads</span>
        }
        trailing={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setFocusPads((current) => !current)}
            title={focusPads ? "Show the combination again" : "Show the pads full screen"}
            aria-label={focusPads ? "Show the combination again" : "Show the pads full screen"}
            aria-pressed={focusPads}
          >
            {focusPads ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        }
        session={session}
        group={activeGroup}
        {...(shownSession === "" ? {} : { sessionId: shownSession })}
        {...(narrow ? { vertical: true } : {})}
        empty={padsEmpty}
        // Clearing the pads clears them for the room as well: it keeps what each session has drawn, and a
        // view that only cleared its own copy would be handed the same drawings on its next visit.
        onClearAll={() => {
          if (readOnly) return; // a read-only link may look at the pads, not empty them
          void session
            .invoke("ndmspc/pads", {
              method: "DELETE",
              ...(activeGroup === "" ? {} : { group: activeGroup }),
              ...(shownSession === "" ? {} : { session: shownSession }),
            })
            .catch(() => undefined); // the view is already clear here either way
        }}
        className="min-h-0 flex-1"
      />
    </div>
  );

  // A dialog a tool opened (its `payload.dialog`) — the browser's THnSparse projection picker, say. It
  // is the form a step would show, asked for directly, so it sits over the whole Explorer and its
  // submit is dispatched on the same session. The key remounts it for a new dialog, so a stale form is
  // never shown.
  const dialogPane =
    state.dialog === null ? null : (
      <NdmspcActionDialog
        key={`${state.dialog.action.path}:${state.dialog.title ?? ""}`}
        dialog={state.dialog}
        session={session}
        path={active}
        onClose={() => session.clearDialog()}
      />
    );

  // A narrow screen has no room for two panes side by side, so they stack: the combination above, the
  // pads below, each taking half of what there is. Focusing the pads still gives them everything, which
  // is the way to work a drawing on a phone.
  const panes = narrow ? (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {focusPads ? null : (
        <div className="flex min-h-0 flex-1 flex-col overflow-auto border-b border-border">
          {combinationPane}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">{padsPane}</div>
    </div>
  ) : (
    <ResizablePanelGroup className={cn("min-h-0 flex-1", className)}>
      {/* Focusing the pads **hides** the pane beside them rather than shrinking it: a sliver of a
        combination is no more use than none, and the drawing is what the view is for while it is being
        looked at. Panels carry explicit ids because the set changes; the pads pane is the one that
        must stay mounted, since it holds what the room has drawn. */}
      {focusPads ? null : (
        <>
          {/* The combination starts at the narrowest it is allowed to be — the pads are what the view is
            usually about — and can be dragged wider when a step needs the room. Sizes here are
            proportions, so the two panes' defaults must add up to 100 for the split to be what it says. */}
          <ResizablePanel id="combination" defaultSize="25%" minSize="20%" className="min-h-0">
            {combinationPane}
          </ResizablePanel>
          <ResizableHandle withHandle />
        </>
      )}

      <ResizablePanel
        id="pads"
        defaultSize={focusPads ? "100%" : "75%"}
        minSize="25%"
        className="min-h-0"
      >
        {padsPane}
      </ResizablePanel>
    </ResizablePanelGroup>
  );

  // The box these panes live in, and the scope a dialog opened here belongs to: a tool's dialog (a
  // browser's projection picker, say) covers the Explorer and the pads rather than the whole window, and
  // is portalled into this box (see workArea.ts).
  return (
    <div ref={setWorkArea} className="relative flex min-h-0 flex-1 flex-col">
      <WorkAreaContext.Provider value={workArea}>
        {panes}
        {dialogPane}
      </WorkAreaContext.Provider>
    </div>
  );
}
