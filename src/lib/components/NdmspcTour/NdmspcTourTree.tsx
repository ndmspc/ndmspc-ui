/**
 * NDMSPC UI — `NdmspcTourTree`.
 *
 * The tours a room offers, nested the way the combination tree nests: a tour sits under the tours of the
 * tool it depends on, so a tour that builds on another is read below it — and a tool that declares more
 * than one lists them together, in the order they name. Picking a row's text folds the tours under it,
 * and the button beside it starts that tour. The row itself is the shared `common/TreeRow`.
 */
import { useState } from "react";

import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcTourEntry } from "../../tour";
import { tourIdOf, tourLabelOf, tourTree } from "../../tour";
import TreeRow from "../common/TreeRow";
import { Button } from "../ui/button";

export interface NdmspcTourTreeProps {
  /** One group's tools; the tours they declare are shown, nested by what each tool depends on. */
  tools: NdmspcMcpTool[];
  /** Starts one of a tool's tours: the tool by name, and the tour by its place in that tool's list. */
  onStart?: (tool: string, index: number) => void;
  /** The tours this browser has finished (see `finishedTours`), ticked so a user sees what they have walked. */
  finished?: ReadonlySet<string>;
}

/** A row's own key: a tool may declare several tours, so the tool alone does not identify one. */
function keyOf(entry: NdmspcTourEntry): string {
  return tourIdOf(entry.tool.name, entry.index);
}

/** The rows whose tour has tours under it, so only those carry a chevron. */
function parentsOf(entries: NdmspcTourEntry[]): Set<string> {
  const parents = new Set<string>();
  entries.forEach((entry, index) => {
    const next = entries[index + 1];
    if (next !== undefined && next.depth > entry.depth) parents.add(keyOf(entry));
  });
  return parents;
}

export default function NdmspcTourTree({ tools, onStart, finished }: NdmspcTourTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const entries = tourTree(tools);
  if (entries.length === 0) return null;

  const parents = parentsOf(entries);
  // A folded row hides the tours under it (its descendants), and nothing else.
  const visible: NdmspcTourEntry[] = [];
  let hiddenBelow: number | null = null;
  for (const entry of entries) {
    if (hiddenBelow !== null) {
      if (entry.depth > hiddenBelow) continue;
      hiddenBelow = null;
    }
    visible.push(entry);
    const key = keyOf(entry);
    if (parents.has(key) && collapsed.has(key)) hiddenBelow = entry.depth;
  }

  const toggle = (key: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="flex flex-col">
      {visible.map((entry) => {
        const key = keyOf(entry);
        const withChildren = parents.has(key);
        return (
          <TreeRow
            key={key}
            depth={entry.depth}
            label={tourLabelOf(entry)}
            detail={entry.tutorial.description}
            finished={finished?.has(key) === true}
            expandable={withChildren}
            expanded={!collapsed.has(key)}
            onToggle={() => toggle(key)}
            // The row's text is the fold, not the start: picking a tour that has tours under it folds
            // them, and a tour with none has nothing to pick.
            onSelect={withChildren ? () => toggle(key) : undefined}
            title={entry.tutorial.name}
            action={
              onStart === undefined ? undefined : (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  title="It walks you through this, a step at a time"
                  onClick={() => onStart(entry.tool.name, entry.index)}
                >
                  Start the tour
                </Button>
              )
            }
          />
        );
      })}
    </div>
  );
}
