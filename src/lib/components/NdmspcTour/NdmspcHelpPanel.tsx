/**
 * NDMSPC UI — the Help panel.
 *
 * What the room is looking at, explained right where the choice is made: the guided tours the tools of
 * the **selected group** declare, read from the room's `tools/list` — the tool's own name for its tour,
 * what the tour does, and a Tour button that walks a user through running it. Nothing here is written
 * per tool: a tool the UI has never heard of is offered the moment a room declares a tour for it.
 */
import { useSyncExternalStore } from "react";

import type { NdmspcTourTool } from "../../tour";
import { getTourState, subscribeTour, tourCatalogue } from "../../tour";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";

export interface NdmspcHelpPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Starts a hands-on guided tour of a tool, by full name; omitted disables the Tour buttons. Only
   * tools are offered here — the room workflow's own tour has its single button in the rooms view.
   */
  onToolTour?: (tool: string) => void;
}

export default function NdmspcHelpPanel({ open, onOpenChange, onToolTour }: NdmspcHelpPanelProps) {
  const state = useSyncExternalStore(subscribeTour, getTourState, getTourState);
  const catalogue = tourCatalogue(state.context.tools);
  // The group the room is on, and of its tools only the ones that declare a tour: this panel is opened
  // beside the group and session pickers, so it answers for what they show and for nothing else.
  const group = catalogue.find((one) => one.name === state.context.group);
  const tours = (group?.tools ?? []).filter((tool) => tool.hasTutorial);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[75vh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{group === undefined ? "Help" : `Help — ${group.label}`}</DialogTitle>
          <DialogDescription>
            {group === undefined
              ? "Open a room to see the guided tours its tools offer."
              : `A guided tour of each ${group.label} tool that offers one — it takes you through running it, a step at a time.`}
          </DialogDescription>
        </DialogHeader>

        <div className="-mr-1 min-h-0 overflow-auto pr-1">
          {group === undefined ? null : tours.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">
              {emptyHint(state.context.connected, group.tools.length)}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {tours.map((tool) => (
                <ToolCard key={tool.name} tool={tool} onToolTour={onToolTour} />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One tour, said the way a user reads it: what it is called, what it does, and a button to start it.
 * The tool's own plumbing — its action id, its HTTP methods, what it needs first and its arguments —
 * belongs in the room's output for whoever writes tools, not in front of someone who just wants to
 * draw a histogram.
 */
function ToolCard({
  tool,
  onToolTour,
}: {
  tool: NdmspcTourTool;
  onToolTour?: (tool: string) => void;
}) {
  return (
    <article className="flex items-start gap-3 rounded-lg border border-border/60 p-3">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-foreground">{tool.label}</p>
        {tool.tourDescription === "" ? null : (
          <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
            {tool.tourDescription}
          </p>
        )}
      </div>
      {onToolTour === undefined || !tool.hasTutorial ? null : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto shrink-0"
          title="It walks you through this, a step at a time"
          onClick={() => onToolTour(tool.name)}
        >
          Start the tour
        </Button>
      )}
    </article>
  );
}

/** Why there is no tour to offer, said plainly. */
function emptyHint(connected: boolean, groupTools: number): string {
  if (!connected) return "Connect to the room to see the tools it offers.";
  if (groupTools > 0) return "None of this group's tools offer a tour.";
  return "This group reported no tools.";
}
