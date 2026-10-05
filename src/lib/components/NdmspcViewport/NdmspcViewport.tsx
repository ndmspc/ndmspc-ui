/**
 * NDMSPC UI — `NdmspcViewport`.
 *
 * A grid of **pads** (`NdmspcPad`), each with its tabs of renderable objects. It is presentational:
 * hand it a `layout` and it draws it; whatever an object's click means arrives at `onAction` for the
 * caller to carry out (over a websocket, over HTTP, or nothing at all).
 *
 * A page is `rows × columns` cells, so a pad sits in the cell its name says (`pad3` in the third
 * cell), the pads in between show as empty, numbered cells, and pads past the page go on the next
 * one — which the pager walks (`maxPads` decides how many pads there is room for in total). Give
 * `onLayoutChange` and the viewport offers that toolbar: the shape of a page, the pager, the pad in
 * hand (where an object that names no pad goes, and which page the picker shows). Give `onClear` and
 * `onClearAll` and it also offers the Clear buttons — the content belongs to the caller, so it is the
 * caller that empties it. The layout belongs to the caller too, which merges the change in.
 *
 * A caller can direct objects itself — build a layout — or let `NdmspcPadSource` build one from what
 * the server sends.
 */
import { Columns3, Minus, Plus, Rows3, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../utils";
import { layoutCells, NDMSPC_DEFAULT_PAD, padNumberOf, pageOfPad } from "../../viewport/types";
import type { NdmspcActionReporter, NdmspcPadGrid, NdmspcPadLayout } from "../../viewport/types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import NdmspcPad from "./NdmspcPad";

/** The most cells a side may be set to (the legacy viewport's own bound). */
const MAX_SIDE = 5;

/** A grid change from the toolbar; a caller merges it into the layout it owns. */
export interface NdmspcPadLayoutPatch {
  rows?: number;
  columns?: number;
  /** Off turns the growing off, so the grid stays exactly the shape it is set to. */
  auto?: boolean;
  maxPads?: number;
  page?: number;
  targetPad?: string;
  mode?: "fixed" | "rotate";
  rotatePads?: string[];
}

export interface NdmspcViewportProps {
  /** The pads to show, and the shape of the grid they sit in. */
  layout: NdmspcPadLayout;
  /**
   * Whether the pads are stacked, one to a row (a narrow screen). The grid then keeps each pad a usable
   * height and scrolls, rather than squeezing every row into the little there is.
   */
  vertical?: boolean;
  /** What the grid's toolbar leads with — the pane's own name, say. */
  leading?: ReactNode;
  /** What it ends with, beside Clear all — the pane's focus button, say. */
  trailing?: ReactNode;
  /** Report what an object produced to the caller, with the renderer's own `args`. */
  onAction?: NdmspcActionReporter;
  /** Called when a pad's shown tab changes. */
  onActiveTabChange?: (padId: string, tabId: string) => void;
  /** Remove one tab from a pad. Without it the pads offer no close button. */
  onCloseTab?: (padId: string, tabId: string) => void;
  /** Report a grid change from the toolbar; the caller merges it into its layout. */
  onLayoutChange?: (patch: NdmspcPadLayoutPatch) => void;
  /** Empty one pad. Without it the pads offer no Clear button. */
  onClear?: (padId: string) => void;
  /** Set whether a pad adds a tab per drawing or replaces the previous one. Without it, no toggle. */
  onToggleAddTabs?: (padId: string, addTabs: boolean) => void;
  /** Empty every pad; asked for once, behind a confirmation (the legacy viewport's too). */
  onClearAll?: () => void;
  /** Extra controls for the toolbar — a caller's own buttons, beside Clear all and the pager. */
  actions?: ReactNode;
  /** What a viewport with no pads says; a plain line by default. */
  empty?: ReactNode;
  className?: string;
}

export default function NdmspcViewport({
  layout,
  onAction,
  onActiveTabChange,
  onCloseTab,
  onLayoutChange,
  onClear,
  onToggleAddTabs,
  onClearAll,
  actions,
  empty,
  vertical = false,
  leading,
  trailing,
  className,
}: NdmspcViewportProps) {
  if (layout.pads.length === 0) {
    // No pads means no toolbar of the grid's own, so what the toolbar would lead with leads this instead:
    // a pane's name and its way back must not disappear just because nothing has been drawn yet.
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
        {leading === undefined ? null : (
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-2 py-1">
            {leading}
          </div>
        )}
        <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-xs text-muted-foreground">
          {empty ?? "Nothing to show yet."}
        </div>
      </div>
    );
  }

  const grid = layoutCells(layout);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {onLayoutChange === undefined ? null : (
        <GridControls
          grid={grid}
          // What the caller asked for (what Reset restores), not what the pads grew it to.
          reserved={layout.maxPads ?? grid.perPage}
          auto={layout.auto !== false}
          vertical={vertical}
          leading={leading}
          trailing={trailing}
          targetPad={layout.targetPad ?? NDMSPC_DEFAULT_PAD}
          mode={layout.mode ?? "fixed"}
          rotatePads={layout.rotatePads ?? []}
          hasContent={layout.pads.some((pad) => pad.tabs.length > 0)}
          onClearAll={onClearAll}
          actions={actions}
          onChange={onLayoutChange}
        />
      )}

      <div
        className="grid min-h-0 flex-1 auto-rows-fr gap-2 p-2"
        style={{
          gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
        }}
      >
        {grid.cells.map((pad, index) => {
          const cell = grid.page * grid.perPage + index;
          if (pad !== undefined) {
            return (
              <NdmspcPad
                key={pad.id}
                pad={pad}
                onAction={onAction}
                onActiveTabChange={onActiveTabChange}
                onCloseTab={
                  onCloseTab === undefined ? undefined : (tabId) => onCloseTab(pad.id, tabId)
                }
                onClear={onClear === undefined ? undefined : () => onClear(pad.id)}
                onToggleAddTabs={onToggleAddTabs}
              />
            );
          }
          // A cell no pad has claimed: numbered while the grid has room for it, blank past the last
          // pad, so the page reads as a grid without inventing pads that do not exist.
          return (
            <div
              key={`empty-${cell}`}
              className="flex items-center justify-center rounded-lg border border-border bg-muted/20"
            >
              {cell < grid.slots ? (
                <span className="text-xs font-bold text-muted-foreground/40">pad{cell + 1}</span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The grid toolbar: the shape of a page, how many pads there are, which page, and the pad in hand. */
function GridControls({
  grid,
  reserved,
  auto,
  vertical = false,
  leading,
  trailing,
  targetPad,
  mode,
  rotatePads,
  hasContent,
  onClearAll,
  actions,
  onChange,
}: {
  grid: NdmspcPadGrid;
  /** What the caller's layout asks for; above one page, there is something for Reset to do. */
  reserved: number;
  /** Whether the grid grows to fit the pads as they fill. */
  auto: boolean;
  /**
   * Whether the pads are one to a page (a narrow screen). The pager is then how you reach them, so the
   * grid's shape and the pad set are not the toolbar's to set.
   */
  vertical?: boolean;
  /** What the toolbar leads with (the pane's own name). */
  leading?: ReactNode;
  /** What it ends with, beside Clear all (the pane's focus button). */
  trailing?: ReactNode;
  /** The pad in hand — where an object that names none goes. */
  targetPad: string;
  /** How those objects are placed: one pad, or the selected pads in turn. */
  mode: "fixed" | "rotate";
  /** The pads that take turns. */
  rotatePads: string[];
  /** Whether any pad holds anything, so Clear all would do something. */
  hasContent: boolean;
  onClearAll?: (() => void) | undefined;
  /** The caller's own toolbar controls. */
  actions?: ReactNode;
  onChange: (patch: NdmspcPadLayoutPatch) => void;
}) {
  // Every pad the grid has room for, plus the pad in hand when it is past the end (a target can be
  // chosen before its pad exists), so the picker can always name what it shows.
  const padIds = padNames(Math.max(grid.slots, padNumberOf(targetPad) ?? 0));

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-2 py-1">
      {/* With growing on, the grid is the pads' to set: the steppers and the presets would be overridden
          by the next drawing, so they are left out rather than left looking like they decide it. */}
      {leading}
      <Stepper
        name="rows"
        label="Rows"
        icon={<Rows3 className="h-3.5 w-3.5" />}
        value={grid.rows}
        onChange={(rows) => onChange({ rows })}
        disabled={auto || vertical}
      />
      <Stepper
        name="columns"
        label="Cols"
        icon={<Columns3 className="h-3.5 w-3.5" />}
        value={grid.columns}
        onChange={(columns) => onChange({ columns })}
        disabled={auto || vertical}
      />
      {/* Growing is a choice: off, the grid is exactly what the steppers and presets set, and the pads
          that do not fit go on a later page, which the pager reaches. A checkbox, not a toggle button —
          it is a plain on/off, and its title says what each state means. */}
      <label
        className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
        title={
          auto
            ? "Grows as pads fill, and only grows"
            : "Stays exactly as set; pads past it go on the next page"
        }
      >
        <input
          type="checkbox"
          className="h-3.5 w-3.5 accent-primary"
          checked={auto}
          onChange={(event) => onChange({ auto: event.target.checked })}
        />
        Auto
      </label>

      <div className="flex items-center gap-1">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Grid:</span>
        <Select
          items={Object.fromEntries(
            GRID_PRESETS.map((preset) => [
              preset.value,
              <GridLabel key={preset.value} rows={preset.rows} columns={preset.columns} />,
            ]),
          )}
          value={`${grid.rows}x${grid.columns}`}
          onValueChange={(value: string | null) => {
            if (value === null) return;
            const [rows, columns] = value.split("x").map(Number);
            // A ready-made shape rather than four clicks on the steppers. `maxPads` is left alone:
            // the pads that already exist stay visible either way. In rotate mode the new grid takes
            // all of its pads by default, so the rotation covers the shape just picked.
            onChange(
              mode === "rotate"
                ? { rows, columns, rotatePads: padNames(rows * columns) }
                : { rows, columns },
            );
          }}
        >
          <SelectTrigger
            className="h-6 w-24 px-1.5 text-[11px]"
            title="A ready-made grid"
            aria-label="Grid"
            disabled={auto || vertical}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {GRID_PRESETS.map((preset) => (
              <SelectItem key={preset.value} value={preset.value} className="text-[11px]">
                <GridLabel rows={preset.rows} columns={preset.columns} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-1">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Max pads:</span>
        <Input
          type="number"
          min={grid.perPage}
          value={grid.slots}
          aria-label="Max pads"
          title="How many pads the grid has room for; the rest go on the next page"
          className="h-6 w-16 px-1.5 text-[11px]"
          // A page always holds its cells and a pad that exists is never hidden, so below either the
          // value snaps back instead of claiming a pad is gone.
          onChange={(event) =>
            onChange({
              maxPads: Math.max(
                grid.perPage,
                Math.floor(Number(event.target.value)) || grid.perPage,
              ),
            })
          }
        />
        <Button
          type="button"
          variant="ghost"
          size="xs"
          title="Reset max pads to rows × cols"
          disabled={vertical || reserved <= grid.perPage}
          onClick={() => onChange({ maxPads: grid.perPage })}
        >
          Reset
        </Button>
      </div>

      <div className="flex items-center gap-1">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Mode:</span>
        <Select
          items={{ fixed: "Fixed", rotate: "Rotate" }}
          value={mode}
          onValueChange={(chosen: string | null) => {
            if (chosen === null) return;
            // Turning rotation on with nothing selected means "all of them", which is what a viewer
            // wants nine times out of ten. Turning it off keeps the selection for next time.
            onChange(
              chosen === "rotate"
                ? { mode: "rotate", rotatePads: rotatePads.length > 0 ? rotatePads : padIds }
                : { mode: "fixed" },
            );
          }}
        >
          <SelectTrigger
            className="h-6 w-20 px-1.5 text-[11px]"
            title="Where an object that names no pad goes: one pad, or the selected ones in turn"
            aria-label="Pad mode"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fixed" className="text-[11px]">
              Fixed
            </SelectItem>
            <SelectItem value="rotate" className="text-[11px]">
              Rotate
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {mode === "rotate" ? (
        <div className="flex items-center gap-1">
          <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
            Pads ({rotatePads.length}/{padIds.length}):
          </span>
          <Select
            multiple
            items={Object.fromEntries(padIds.map((padId) => [padId, padId]))}
            value={rotatePads}
            onValueChange={(chosen: string[] | null) => {
              if (chosen !== null) onChange({ rotatePads: chosen });
            }}
          >
            <SelectTrigger
              className="h-6 w-24 px-1.5 text-[11px]"
              title="The pads that take turns"
              aria-label="Pads to rotate through"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {padIds.map((padId) => (
                <SelectItem key={padId} value={padId} className="text-[11px]">
                  {padId}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="flex items-center gap-1">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase">Pad:</span>
        <Select
          items={Object.fromEntries(padIds.map((padId) => [padId, padId]))}
          value={targetPad}
          onValueChange={(padId: string | null) => {
            if (padId === null) return;
            // Picking a pad shows the page it lives on; it is also where an object that names no pad
            // of its own will go (see `NdmspcPadLayout.targetPad`).
            onChange({ targetPad: padId, page: pageOfPad(padId, grid) });
          }}
        >
          <SelectTrigger
            className="h-6 w-20 px-1.5 text-[11px]"
            title={
              mode === "rotate"
                ? "The pad whose turn it is; picking one starts the rotation there"
                : "The pad in hand: where an object that names no pad goes. Picking one shows its page."
            }
            aria-label="Select pad"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {padIds.map((padId) => (
              <SelectItem key={padId} value={padId} className="text-[11px]">
                {padId}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="ml-auto flex items-center gap-1">
        {actions}

        {onClearAll === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            title="Reset all pads"
            disabled={!hasContent}
            onClick={() => {
              // Destructive and easy to mis-click, so it asks first — as the legacy viewport did.
              if (window.confirm("Are you sure you want to clear all pads?")) onClearAll();
            }}
          >
            <Trash2 />
            Clear all
          </Button>
        )}

        {/* The pane's own button, with the pages it controls: between Clear all and the pager. */}
        {trailing}

        {grid.pages > 1 ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="xs"
              title="Previous page"
              disabled={grid.page === 0}
              onClick={() => onChange({ page: grid.page - 1 })}
            >
              Prev
            </Button>
            <span className="text-[10px] text-muted-foreground">
              Page {grid.page + 1} / {grid.pages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              title="Next page"
              disabled={grid.page >= grid.pages - 1}
              onClick={() => onChange({ page: grid.page + 1 })}
            >
              Next
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The pad names a grid has room for: `pad1`, `pad2`, … `padN`. */
function padNames(slots: number): string[] {
  return Array.from({ length: slots }, (_, index) => `pad${index + 1}`);
}

/**
 * The ready-made grids: every shape up to {@link MAX_SIDE} a side, the smallest first, so the
 * common ones (`1 × 1`, `2 × 2`) are a pick away rather than a run of clicks on the steppers.
 */
const GRID_PRESETS: Array<{ value: string; rows: number; columns: number }> = (() => {
  const presets: Array<{ value: string; rows: number; columns: number }> = [];
  for (let rows = 1; rows <= MAX_SIDE; rows += 1) {
    for (let columns = 1; columns <= MAX_SIDE; columns += 1) {
      presets.push({ value: `${rows}x${columns}`, rows, columns });
    }
  }
  return presets.sort(
    (left, right) =>
      left.rows * left.columns - right.rows * right.columns ||
      left.rows - right.rows ||
      left.columns - right.columns,
  );
})();

/** A preset as it reads in the picker: a picture of the grid, then its shape. */
function GridLabel({ rows, columns }: { rows: number; columns: number }) {
  return (
    <span className="flex items-center gap-2">
      <span
        className="grid h-3.5 w-3.5 shrink-0 gap-px"
        style={{
          gridTemplateRows: `repeat(${rows}, 1fr)`,
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
        }}
        aria-hidden="true"
      >
        {Array.from({ length: rows * columns }, (_, cell) => (
          <span key={cell} className="rounded-[1px] bg-current opacity-60" />
        ))}
      </span>
      {rows} × {columns}
    </span>
  );
}

/** One −/+ stepper, bounded to 1..{@link MAX_SIDE}. */
function Stepper({
  name,
  label,
  icon,
  value,
  onChange,
  disabled = false,
}: {
  /** The plural name, for the buttons' labels ("More rows"). */
  name: string;
  /** What the stepper reads as. */
  label: string;
  icon: ReactNode;
  value: number;
  onChange: (value: number) => void;
  /** Left out while the grid is not the steppers' to set (see the Auto box). */
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="flex items-center gap-1 text-[10px] tracking-wide text-muted-foreground uppercase">
        {icon}
        {label}:
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        title={`Fewer ${name}`}
        aria-label={`Fewer ${name}`}
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </Button>
      <span className="w-4 text-center text-[11px] text-foreground">{value}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        title={`More ${name}`}
        aria-label={`More ${name}`}
        disabled={disabled || value >= MAX_SIDE}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </Button>
    </div>
  );
}
