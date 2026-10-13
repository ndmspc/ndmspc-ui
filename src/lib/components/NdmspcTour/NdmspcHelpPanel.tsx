/**
 * NDMSPC UI — the Help panel.
 *
 * What the room is looking at, explained right where the choice is made: the guided tours the tools of
 * the **selected group** declare, read from the room's `tools/list` — the tool's own name for its tour,
 * what the tour does, and a Tour button that walks a user through running it. Nothing here is written
 * per tool: a tool the UI has never heard of is offered the moment a room declares a tour for it.
 *
 * Opened with no room context (the rooms view) there is no tool to answer for, so it proposes the room
 * workflow's own tour — and says, once, that this same panel is where a room's tool tours appear.
 */
import { Sparkles } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  finishedTours,
  getTourState,
  groupOfToolInfo,
  helpTipSeen,
  markHelpTipSeen,
  subscribeFinishedTour,
  subscribeTour,
  tourCatalogue,
  WORKFLOW_TOUR_ID,
} from "../../tour";
import FinishedTick from "../common/FinishedTick";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import NdmspcTourTree from "./NdmspcTourTree";

export interface NdmspcHelpPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Starts the room workflow tour — creating a room and entering it. It is offered **only** with no room
   * context: on the rooms view a tool's tour would have nothing to talk to, so the panel proposes the
   * one tour that view is about. Omitted disables the button.
   */
  onStartTour?: () => void;
  /**
   * Starts one of a tool's guided tours, by the tool's full name and the tour's place in that tool's
   * list; omitted disables the Tour buttons. Only tools are offered beside it — in a room the room
   * workflow's own tour has its single button in the rooms toolbar, and is not repeated here.
   */
  onToolTour?: (tool: string, index: number) => void;
}

export default function NdmspcHelpPanel({
  open,
  onOpenChange,
  onStartTour,
  onToolTour,
}: NdmspcHelpPanelProps) {
  const state = useSyncExternalStore(subscribeTour, getTourState, getTourState);
  // Which tours have been walked to their end in this browser — ticked in the list below, so a user can
  // see what they have already been through (and the settings can forget it all).
  const finished = useSyncExternalStore(subscribeFinishedTour, finishedTours, finishedTours);
  const catalogue = tourCatalogue(state.context.tools);
  // A tour runs things, and a read-only link may not — so no tour is offered in one (the reference a
  // group does have is still shown; it is a read).
  const readOnly = state.context.readOnly;
  // The group the room is on, and of its tools only the ones that declare a tour: this panel is opened
  // beside the group and session pickers, so it answers for what they show and for nothing else.
  const group = catalogue.find((one) => one.name === state.context.group);
  // Of the group's tools, the ones that declare a tour: the tree below reads them out and nests each
  // under the tour of the tool it builds on.
  const tours = (group?.tools ?? []).filter((tool) => tool.hasTutorial);
  // The group's own tools, for the tree to read: the catalogue is the reader's view, not the tree's.
  const scopedTools =
    group === undefined
      ? []
      : state.context.tools.filter((tool) => groupOfToolInfo(tool) === group.name);
  // The tip below is emphasised the first time it is read and plain afterwards — noticed once, not
  // every time. Read once on mount (a browser's own memory), written when the panel is opened.
  const [tipIsNew] = useState(() => !helpTipSeen());
  useEffect(() => {
    if (open) markHelpTipSeen();
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[75vh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{group === undefined ? "Help" : `Help — ${group.label}`}</DialogTitle>
          <DialogDescription>
            {group === undefined
              ? "What the room workflow is — creating a room and entering it — walked through, a step at a time."
              : `A guided tour of each ${group.label} tool that offers one — it takes you through running it, a step at a time.`}
          </DialogDescription>
        </DialogHeader>

        <div className="-mr-1 min-h-0 overflow-auto pr-1">
          {/* No room context: this is the rooms view, whose subject is the workflow itself — so the tour
              proposed here is the room one, not a list of tools there is no room to run. */}
          {group === undefined ? (
            <>
              <article className="flex items-start gap-3 rounded-lg border border-border/60 p-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                    The room tour
                    {finished.has(WORKFLOW_TOUR_ID) ? <FinishedTick /> : null}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
                    Create a room, watch it start, and go in — the whole workflow, step by step.
                  </p>
                </div>
                {onStartTour === undefined ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-auto shrink-0"
                    onClick={onStartTour}
                  >
                    Start the tour
                  </Button>
                )}
              </article>
              {/* The one thing worth knowing about this panel: it fills with tools once there is a room.
                A gentle card — tinted with a badge the first time, plain afterwards — so it is noticed
                without becoming part of the furniture. */}
              <div
                className={`mt-3 flex items-start gap-2 rounded-lg border p-2.5 ${
                  tipIsNew ? "border-primary/40 bg-primary/5" : "border-border/60"
                }`}
              >
                <Sparkles
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    tipIsNew ? "text-primary" : "text-muted-foreground"
                  }`}
                />
                <p className="text-[12px] leading-5 text-muted-foreground">
                  Every tool has a tour of its own. Open this Help inside a room and the tours of
                  that room&apos;s tools are listed here.
                </p>
                {tipIsNew ? (
                  <span className="ml-auto shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                    New
                  </span>
                ) : null}
              </div>
            </>
          ) : readOnly ? (
            <p className="text-[12px] text-muted-foreground">
              This room is read-only: a tour runs tools, and this link may only look, so none is
              offered here.
            </p>
          ) : tours.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">
              {emptyHint(state.context.connected, group.tools.length)}
            </p>
          ) : (
            <NdmspcTourTree tools={scopedTools} onStart={onToolTour} finished={finished} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Why there is no tour to offer, said plainly. */
function emptyHint(connected: boolean, groupTools: number): string {
  if (!connected) return "Connect to the room to see the tools it offers.";
  if (groupTools > 0) return "None of this group's tools offer a tour.";
  return "This group reported no tools.";
}
