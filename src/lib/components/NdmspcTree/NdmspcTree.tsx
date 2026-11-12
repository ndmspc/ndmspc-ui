/**
 * NDMSPC UI — `NdmspcTree`.
 *
 * A collapsible tree, presentational and generic: it draws a `NdmspcTree`'s nodes and reports what
 * the user did. The two surfaces that use it differ only in what a click means — the viewport's
 * `tree` renderer forwards the node's `action`, the Inspector's `format:"tree"` field sets its value
 * to the node's `id` — so the component itself decides nothing about either.
 *
 * A tree shows its shape at once — a folder whose children are already there is drawn open — and from
 * then on expansion is the user's: what they opened stays open, what they closed stays closed, and
 * children arriving later (a lazy load, or the server re-sending a folder it happens to have
 * expanded) do **not** open a folder nobody here clicked. That last part is what keeps one click from
 * rearranging a tree somebody else was looking at.
 *
 * The seed is a **snapshot** taken when the tree becomes a different tree (`nodeShape`): the folders
 * that had children then, and only those. It is not recomputed per render, so a folder that gains
 * children later is not swept open with it — the same reason the array itself is not compared, since
 * the host rebuilds the nodes on every render.
 *
 * Expanding a childless-but-expandable node reports it through `onToggle`, so the host can fetch them;
 * the node opens straight away, so they are shown when they land. A node that can be expanded is
 * navigational — clicking its row opens it, as the chevron does — and only a leaf reports a click, so a
 * directory is never mistaken for something to draw.
 *
 * A tree may also **pick several** rows (`multi`): a press is then a tick, on a leaf or on a folder
 * alike, and opening stays the chevron's alone — so a whole branch is chosen without its children being
 * loaded. The picks are the host's (`selectedIds`), because what a set of ids means is the host's too.
 */
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Folder,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import {
  allOpen,
  defaultOpenIds,
  isExpandable,
  nodeShape,
  togglePick,
  visibleRows,
} from "../../tree/model";
import type { NdmspcTreeBadge, NdmspcTreeNode } from "../../tree/model";
import { cn } from "../../utils";

/**
 * What the user has opened, per tree, remembered **outside** the component.
 *
 * A tree can be remounted under it at any moment — the Inspector rebuilds its form when the tool's
 * schema changes, which drawing an object does — and state held inside the component dies with it. That
 * is what made a collapsed folder come back open: every publish re-seeded the expansion from the data,
 * and the data still had that folder's children (the server never forgets a path it expanded). Keeping
 * the choice here, keyed by the tree's own ids, is what survives the remount.
 *
 * Seeded once per tree with the folders that had children when it was first seen, so a known tree shows
 * its shape at once; afterwards only a click changes it.
 */
const openedByTree = new Map<string, ReadonlySet<string>>();

/** How many trees' expansions are remembered; the oldest is dropped beyond this. */
const KEEP_TREES = 16;

function openedFor(shape: string, nodes: NdmspcTreeNode[]): ReadonlySet<string> {
  const remembered = openedByTree.get(shape);
  if (remembered !== undefined) {
    // Re-inserted so the map's order stays least-recently-used-first, which is what `keepOpen` trims.
    openedByTree.delete(shape);
    openedByTree.set(shape, remembered);
    return remembered;
  }
  const seed = defaultOpenIds({ nodes });
  keepOpen(shape, seed);
  return seed;
}

/** Remember one tree's expansion; `ids` is the whole open set. */
function keepOpen(shape: string, ids: ReadonlySet<string>): void {
  openedByTree.delete(shape);
  openedByTree.set(shape, ids);
  while (openedByTree.size > KEEP_TREES) {
    const oldest = openedByTree.keys().next();
    if (oldest.done === true) break;
    openedByTree.delete(oldest.value);
  }
}

export interface NdmspcTreeProps {
  /** The top-level nodes to draw. */
  nodes: NdmspcTreeNode[];
  /** The id of the selected node, highlighted. */
  selectedId?: string;
  /**
   * Pick **several** rows instead of one: each row carries a tick, and a press toggles it rather than
   * opening or reporting it — which is what lets a folder itself be picked (a whole branch, say) without
   * being opened. Off by default, so a tree that selects one thing keeps its behaviour.
   */
  multi?: boolean;
  /** The picked ids, when `multi` — held by the host, which decides what a selection means. */
  selectedIds?: string[];
  /** Called with the whole new selection (order kept) when a row is toggled in `multi` mode. */
  onSelectionChange?: (ids: string[]) => void;
  /** Disable every interaction (e.g. while a form runs). */
  disabled?: boolean;
  /** Called when a row is clicked — the host decides what that means. */
  onNodeClick?: (node: NdmspcTreeNode) => void;
  /**
   * Called when a node's **badge** is clicked: the second thing to do with a row, which the host
   * carries out without the row's own click happening (a badge never expands or selects).
   */
  onBadgeClick?: (badge: NdmspcTreeBadge) => void;
  /** Called when expansion changes; `open` is the state the user asked for. */
  onToggle?: (node: NdmspcTreeNode, open: boolean) => void;
  /** What to say when there is nothing to draw. */
  empty?: ReactNode;
  /**
   * Show the expand-all/collapse-all control above the tree. One button that flips: it reads
   * "Collapse all" once everything with children is open. Default true.
   */
  controls?: boolean;
  className?: string;
}

export default function NdmspcTree({
  nodes,
  selectedId,
  multi = false,
  selectedIds,
  onSelectionChange,
  disabled = false,
  onNodeClick,
  onBadgeClick,
  onToggle,
  empty,
  controls = true,
  className,
}: NdmspcTreeProps) {
  /**
   * What is open for this tree — read from the store, so a remount does not lose it (see `openedByTree`).
   *
   * The component keeps a counter only to re-render after a click; the set itself lives outside.
   */
  const shape = nodeShape(nodes);
  const [, redraw] = useState(0);
  const open = openedFor(shape, nodes);
  const rows = visibleRows({ nodes }, open);
  const openable = defaultOpenIds({ nodes });
  const everyOpen = allOpen({ nodes }, open);

  if (rows.length === 0) {
    return (
      <p className={cn("px-1 py-2 text-[11px] text-muted-foreground", className)}>
        {empty ?? "Nothing to show."}
      </p>
    );
  }

  const setOpen = (ids: ReadonlySet<string>) => {
    keepOpen(shape, ids);
    redraw((count) => count + 1);
  };

  const toggle = (node: NdmspcTreeNode) => {
    if (disabled) return;
    const hasChildren = node.children !== undefined && node.children.length > 0;
    const ids = new Set(open);

    // A folder remembered as open with nothing under it was never loaded in *this* tree: a re-published
    // schema drops the children it used to carry, while the expansion survives by shape (ids only). It
    // reads as closed, so the click must fetch its children rather than "close" it — otherwise the first
    // click does nothing visible and a second one is needed.
    if (ids.has(node.id) && !hasChildren && node.loadAction !== undefined) {
      onToggle?.(node, true);
      return;
    }

    if (ids.has(node.id)) ids.delete(node.id);
    else ids.add(node.id);
    setOpen(ids);
    // Nothing loaded yet: ask the host for the children. The node is already marked open, so they are
    // shown the moment they arrive (see the module comment).
    if (!hasChildren) onToggle?.(node, true);
  };

  /**
   * A row was clicked. A node that can be expanded is **navigational** — a directory (or a TTree, which
   * expands to its branches) is not an object to draw — so clicking it opens it, exactly like the
   * chevron. Only a leaf reports a click, which is what draws it.
   */
  const activate = (node: NdmspcTreeNode) => {
    if (disabled) return;
    // A tree that picks several things: a press is a tick, on a leaf or on a folder alike. Opening stays
    // the chevron's job, so a whole branch can be picked without its children being loaded.
    if (multi) {
      onSelectionChange?.(togglePick(selectedIds ?? [], node.id));
      return;
    }
    if (isExpandable(node)) {
      toggle(node);
      return;
    }
    onNodeClick?.(node);
  };

  return (
    <div
      className={cn(
        "relative font-mono text-[11px] leading-5 select-none",
        // The control sits in the corner rather than on a line of its own, so it does not push the
        // tree down. That band is kept clear of row text here, since the rows are block children of
        // this box and shrink to the content width.
        controls && openable.size > 0 && "pr-6",
        className,
      )}
    >
      {controls && openable.size > 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(everyOpen ? new Set<string>() : openable)}
          title={everyOpen ? "Collapse every open folder" : "Open every folder"}
          aria-label={everyOpen ? "Collapse all" : "Expand all"}
          className="absolute top-0 right-0 z-10 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          {/* Two arrows pointing at each other while everything is open (what the press will do is
              close it), pointing apart when something is closed. */}
          {everyOpen ? (
            <ChevronsDownUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronsUpDown className="h-3.5 w-3.5" />
          )}
        </button>
      ) : null}
      {rows.map(({ node, depth }) => {
        const expandable = isExpandable(node);
        const isOpen = open.has(node.id);
        const picked = multi && (selectedIds ?? []).includes(node.id);
        const selected = selectedId !== undefined && selectedId === node.id;
        const badge = node.badge;
        return (
          <div
            key={node.id}
            data-tour={`tree-node:${node.id}`}
            className="flex items-center gap-0.5"
            style={{ paddingLeft: depth * 12 }}
          >
            {expandable ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggle(node)}
                aria-expanded={isOpen}
                aria-label={isOpen ? "Collapse" : "Expand"}
                data-tour={`tree-expand:${node.id}`}
                className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              >
                {isOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" aria-hidden="true" />
            )}
            {expandable ? (
              <Folder className="h-3 w-3 shrink-0 text-muted-foreground" />
            ) : (
              <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => activate(node)}
              title={node.detail === undefined ? node.label : `${node.label} (${node.detail})`}
              role={multi ? "checkbox" : undefined}
              aria-checked={multi ? picked : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left transition-colors disabled:opacity-50",
                picked || selected
                  ? "bg-primary/10 text-foreground"
                  : "text-foreground/90 hover:bg-muted/50",
              )}
            >
              {/* What a press will do, where a press picks: a box, ticked when the row is picked. */}
              {multi ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex h-3 w-3 shrink-0 items-center justify-center rounded-sm border transition-colors",
                    picked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/60 text-transparent",
                  )}
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
              ) : null}
              <span className="truncate">{node.label}</span>
              {node.detail === undefined || node.detail === "" ? null : (
                <span className="shrink-0 text-[10px] text-muted-foreground">{node.detail}</span>
              )}
              {/* A second thing to do with the row, without taking the row's own click: the badge acts,
                  the row stays what it is (a tree that expands, an object that draws). It sits right
                  after the label, so it reads as the next thing said about the object rather than as
                  something pushed to the row's edge. */}
              {badge === undefined ? null : (
                <span
                  role="button"
                  tabIndex={0}
                  title={badge.label}
                  data-tour={`tree-badge:${node.id}`}
                  className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-1.5 text-[9px] font-medium text-primary transition-colors hover:bg-primary/20"
                  onClick={(event) => {
                    event.stopPropagation();
                    onBadgeClick?.(badge);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    event.stopPropagation();
                    onBadgeClick?.(badge);
                  }}
                >
                  {badge.label}
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
