/**
 * NDMSPC UI — `TreeRow`, the chrome one row of an indented tree is drawn with.
 *
 * A tree in the UI is a column of rows, each indented by its depth, with a chevron when it can be
 * folded, a muted line under its label, and a tick when its subject has been finished. Both the
 * combination tree and the tours tree read the same way, so the row itself lives here and each of them
 * supplies only what its own rows say.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../utils";
import FinishedTick from "./FinishedTick";

/** How far one level of nesting indents the row, in pixels. */
const INDENT = 12;

export interface TreeRowProps {
  /** How deep the row sits: children are indented one step under their parent. */
  depth: number;
  /** The row's main label. */
  label: string;
  /** The muted line under the label (an action, an id, a description); omitted for none. */
  detail?: ReactNode;
  /** Show a chevron and let the row be folded; the caller keeps the folded state. */
  expandable?: boolean;
  /** Whether it is unfolded (only meaningful with `expandable`). */
  expanded?: boolean;
  /** Called when the chevron is pressed. */
  onToggle?: () => void;
  /** Whether the row is the picked one, drawn highlighted. */
  selected?: boolean;
  /** Called when the row itself is pressed; without one the row offers nothing to press. */
  onSelect?: () => void;
  /** A tooltip for the row. */
  title?: string;
  /** Whether the row's subject has been finished — a tour walked to its end, say — marked with a tick. */
  finished?: boolean;
  /** A small dot after the label — "this one is live". */
  marker?: boolean;
  /** The dot's tooltip. */
  markerTitle?: string;
  /** A control drawn after the row (a "Start the tour" button, say); omitted for none. */
  action?: ReactNode;
}

export default function TreeRow({
  depth,
  label,
  detail,
  expandable = false,
  expanded = true,
  onToggle,
  selected = false,
  onSelect,
  title,
  finished = false,
  marker = false,
  markerTitle,
  action,
}: TreeRowProps) {
  return (
    <div className="flex items-start gap-0.5" style={{ paddingLeft: depth * INDENT }}>
      {expandable ? (
        <button
          type="button"
          onClick={onToggle}
          title={expanded ? "Collapse" : "Expand"}
          aria-expanded={expanded}
          className="mt-1.5 shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
      ) : (
        <span className="mt-1.5 w-4 shrink-0" aria-hidden="true" />
      )}
      <button
        type="button"
        title={title}
        onClick={onSelect}
        disabled={onSelect === undefined}
        className={cn(
          "block flex-1 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
          selected
            ? "bg-primary/10 text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
          onSelect === undefined && "cursor-default",
        )}
      >
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{label}</span>
          {finished ? <FinishedTick /> : null}
          {marker ? (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
              title={markerTitle}
            />
          ) : null}
        </span>
        {detail === undefined ? null : (
          <span className="mt-0.5 block text-[10px] text-muted-foreground">{detail}</span>
        )}
      </button>
      {action === undefined ? null : <span className="mt-1.5 shrink-0">{action}</span>}
    </div>
  );
}
