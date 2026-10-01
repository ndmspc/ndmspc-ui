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
 * Running a step and looking at the result used to be two different views; this is the loop in one.
 * Panes are drag-resizable, and the sizes are not persisted (a reload starts from the defaults).
 *
 * Ported in spirit from the legacy `app_old` Inspector + workspace rail, reworked around the server's
 * combination tree.
 */
import { Maximize2, Minimize2 } from "lucide-react";
import { useSyncExternalStore, useState } from "react";
import type { ReactNode } from "react";

import { shownGroupOf } from "../../explorer/group";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import { groupTools } from "../../tools";
import { cn } from "../../utils";
import NdmspcPadView from "../NdmspcPadView";
import { Button } from "../ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/resizable";
import NdmspcCombinationEditor from "./NdmspcCombinationEditor";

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
  /** Where the pads pane remembers its grid; see `NdmspcPadView`. */
  storageKey?: string;
  /**
   * The tool group to show, held by the caller (a room holds one across its views, and the picker sits
   * in the pane above this one). The Explorer keeps its own when this is unset, so it stays usable on
   * its own.
   */
  group?: string;
  /** What the pads pane says when it has nothing to show. */
  padsEmpty?: ReactNode;
  className?: string;
}

export default function NdmspcExplorer({
  session,
  title = "Combination",
  readOnly = false,
  group,
  storageKey,
  padsEmpty,
  className,
}: NdmspcExplorerProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  /** What the user picked, or `null` while they have picked nothing yet. */
  const [picked, setPicked] = useState<string[] | null>(null);
  /** Whether the pads have the view to themselves, the pane beside them hidden. */
  const [focusPads, setFocusPads] = useState(false);

  const roots = state.combinations?.roots ?? [];
  // Until something is picked, the pane describes the room rather than an empty step: the combination
  // the room has active, else the first it holds. Connecting to a room that already has work in it —
  // its session restored, say — then shows that work instead of "not created yet".
  const active = state.combinations?.active ?? [];
  const seed = active.length > 0 ? active : roots.length > 0 ? [roots[0].id] : [];
  const path = picked ?? seed;

  // Actions are grouped the way the tools view groups them, and one group is shown at a time: the
  // caller's choice, else the first group the room declares. One rule, in the helper, so the pane's
  // picker and the view below it cannot disagree about which group is being shown.
  const groups = groupTools(state.tools);
  const activeGroup = shownGroupOf(groups, { explicit: group });
  const scoped =
    groups.find((one) => one.name === activeGroup)?.tools.map((entry) => entry.tool) ?? [];

  return (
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
            <NdmspcCombinationEditor
              session={session}
              title={title}
              tools={scoped}
              group={activeGroup}
              toolsLoading={state.toolsLoading}
              toolsError={state.toolsError}
              toolsHint={state.toolsHint}
              workspace={state.workspace}
              readOnly={readOnly}
              roots={roots}
              path={path}
              onSelect={setPicked}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
        </>
      )}

      {/* The drawing the rest of the view is about: the same panel a room shows on its own, fed by the
          same session, so a Run is visible where it was started. */}
      <ResizablePanel
        id="pads"
        defaultSize={focusPads ? "100%" : "75%"}
        minSize="25%"
        className="min-h-0"
      >
        <div className="flex h-full min-h-0 flex-col">
          {/* The pane's own header, so the toggle stays reachable whatever the pads are showing — an
              empty viewport draws no toolbar of its own, and the way back must not disappear. */}
          <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
            Pads
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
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
          </div>
          <NdmspcPadView
            session={session}
            storageKey={storageKey}
            empty={padsEmpty}
            className="min-h-0 flex-1"
          />
        </div>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
