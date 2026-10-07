/**
 * NDMSPC UI — `CpuChip`.
 *
 * What the room is using of the CPU it was given (`0.2/0.25`), beside the view/group/session controls
 * and just left of the memory chip: the two things a room consumes, side by side where the work
 * happens.
 *
 * It is deliberately **not** graded, where the memory chip is: a room burning its whole CPU share is
 * doing what it is there for, while filling its memory is what kills it. So this carries the plain
 * reading and the memory chip is the one that changes colour.
 *
 * The reading is the session's own (`NdmspcServerStats`): the server reports CPU as cumulative
 * seconds, and the session turns successive heartbeats into the rate shown here.
 */
import { Cpu } from "lucide-react";

import type { NdmspcServerStats } from "../../room/types";
import { cn } from "../../utils";

export interface CpuChipProps {
  /** The room's statistics from its heartbeats, or `null` until two readings have arrived. */
  stats: NdmspcServerStats | null;
  /** Opens the surface that explains the reading (the room's Server info). */
  onClick?: () => void;
  className?: string;
}

export default function CpuChip({ stats, onClick, className }: CpuChipProps) {
  const used = stats === null ? "" : stats.coresUsed;
  const title =
    stats === null
      ? "CPU — no reading yet: a rate needs two heartbeats"
      : `CPU — ${stats.coresUsed} cores over ${(stats.dtMs / 1000).toFixed(1)}s, of the ${stats.numCpus} this room may use (${stats.cpuTotal})`;
  const className$ = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors",
    onClick === undefined ? "" : "hover:bg-muted/60",
    className,
  );
  const content = (
    <>
      <Cpu className="h-3.5 w-3.5" />
      CPU{used === "" ? "" : ` ${used}`}
    </>
  );

  if (onClick === undefined) {
    return (
      <span className={className$} title={title} aria-label={title}>
        {content}
      </span>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className$} title={title} aria-label={title}>
      {content}
    </button>
  );
}
