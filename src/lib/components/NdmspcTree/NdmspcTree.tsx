/**
 * NDMSPC UI — `NdmspcTree`.
 *
 * A collapsible tree, presentational and generic: it draws a `NdmspcTree`'s nodes and reports what
 * the user did. The two surfaces that use it differ only in what a click means — the viewport's
 * `tree` renderer forwards the node's `action`, the Inspector's `format:"tree"` field sets its value
 * to the node's `id` — so the component itself decides nothing about either.
 *
 * Expansion follows the data: a node with children is shown expanded unless the user collapsed it, so
 * children that arrive later (a lazy load) appear on their own. Expanding a childless-but-expandable
 * node reports it through `onToggle`, so the host can fetch them. A node that can be expanded is
 * navigational — clicking its row opens it, as the chevron does — and only a leaf reports a click, so
 * a directory is never mistaken for something to draw.
 */
import { ChevronDown, ChevronRight, FileText, Folder } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { allOpen, defaultOpenIds, isExpandable, visibleRows } from "../../tree/model";
import type { NdmspcTreeBadge, NdmspcTreeNode } from "../../tree/model";
import { cn } from "../../utils";

export interface NdmspcTreeProps {
  /** The top-level nodes to draw. */
  nodes: NdmspcTreeNode[];
  /** The id of the selected node, highlighted. */
  selectedId?: string;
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
  disabled = false,
  onNodeClick,
  onBadgeClick,
  onToggle,
  empty,
  controls = true,
  className,
}: NdmspcTreeProps) {
  // Only what the user collapsed is kept: everything else is derived, so a lazy load (children
  // arriving in a new value) shows up without an effect syncing the prop into state.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  const openable = defaultOpenIds({ nodes });
  const open = new Set(openable);
  for (const id of collapsed) open.delete(id);
  const rows = visibleRows({ nodes }, open);
  const everyOpen = allOpen({ nodes }, open);

  if (rows.length === 0) {
    return (
      <p className={cn("px-1 py-2 text-[11px] text-muted-foreground", className)}>
        {empty ?? "Nothing to show."}
      </p>
    );
  }

  const toggle = (node: NdmspcTreeNode) => {
    if (disabled) return;
    const hasChildren = node.children !== undefined && node.children.length > 0;
    if (!hasChildren) {
      // Nothing loaded yet: ask the host for the children.
      onToggle?.(node, true);
      return;
    }
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  };

  /**
   * A row was clicked. A node that can be expanded is **navigational** — a directory (or a TTree, which
   * expands to its branches) is not an object to draw — so clicking it opens it, exactly like the
   * chevron. Only a leaf reports a click, which is what draws it.
   */
  const activate = (node: NdmspcTreeNode) => {
    if (disabled) return;
    if (isExpandable(node)) {
      toggle(node);
      return;
    }
    onNodeClick?.(node);
  };

  return (
    <div className={cn("font-mono text-[11px] leading-5 select-none", className)}>
      {controls && openable.size > 0 ? (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCollapsed(everyOpen ? new Set(openable) : new Set<string>())}
            className="rounded px-1 py-0.5 text-[10px] uppercase text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            {everyOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      ) : null}
      {rows.map(({ node, depth }) => {
        const expandable = isExpandable(node);
        const isOpen = open.has(node.id);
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
              className={cn(
                "flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left transition-colors disabled:opacity-50",
                selected ? "bg-primary/10 text-foreground" : "text-foreground/90 hover:bg-muted/50",
              )}
            >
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
