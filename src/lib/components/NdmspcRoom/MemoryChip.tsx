/**
 * NDMSPC UI — `MemoryChip`.
 *
 * How full the room is, as one chip beside the view/group/session controls — where the work happens,
 * so a room filling up is noticed without opening the server info panel. It is always on: green while
 * the reading is comfortable, amber at the warning threshold and red at the critical one (both a
 * deployment's to set), so it holds its place and its reading instead of appearing only when something
 * is wrong.
 *
 * It doubles as the trigger for the panel that explains the reading (the room's Server info), so the
 * detail lives in one place and the chip only says whether there is something to look at.
 */
import { AlertTriangle, MemoryStick } from "lucide-react";

import { memoryReading, memoryThresholdPercents } from "../../room/memory";
import type { NdmspcMemoryLevel } from "../../room/memory";
import { cn } from "../../utils";
import { formatKb } from "./format";

export interface MemoryChipProps {
  /** The room's last heartbeat payload (carries `system.mem_rss_kb`/`mem_max_kb`). */
  heartbeat: Record<string, unknown> | null;
  /** Opens the surface that explains the reading (the server info panel). */
  onClick?: () => void;
  className?: string;
}

/** How each level reads: its wash and its icon, the way the connection chip colours its own state. */
const TONES: Record<NdmspcMemoryLevel, string> = {
  ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-600",
  critical: "border-destructive/40 bg-destructive/10 text-destructive",
};

export default function MemoryChip({ heartbeat, onClick, className }: MemoryChipProps) {
  const { level, percent, rssKb, maxKb } = memoryReading(heartbeat);
  const cuts = memoryThresholdPercents();
  const used =
    percent === null || rssKb === null || maxKb === null
      ? "nothing to compare against yet"
      : `${formatKb(rssKb)} of ${formatKb(maxKb)} (${percent}%)`;
  const title =
    level === "critical"
      ? `Memory critical — ${used}; red from ${cuts.critical}% of the limit`
      : level === "warning"
        ? `Memory high — ${used}; amber from ${cuts.warning}% of the limit`
        : `Memory — ${used}; amber from ${cuts.warning}% of the limit`;
  const className$ = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors",
    TONES[level],
    onClick === undefined ? "" : "hover:bg-muted/60",
    className,
  );
  const content =
    level === "ok" ? (
      <>
        <MemoryStick className="h-3.5 w-3.5" />
        MEM{percent === null ? "" : ` ${percent}%`}
      </>
    ) : (
      <>
        <AlertTriangle className={cn("h-3.5 w-3.5", level === "critical" && "animate-pulse")} />
        MEM {percent}%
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
