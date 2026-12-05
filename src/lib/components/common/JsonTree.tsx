/**
 * NDMSPC UI — a small collapsible JSON tree.
 *
 * Renders a parsed JSON value with expandable objects/arrays and type-coloured
 * leaves, so a websocket frame's payload can be read at a glance. Remount it
 * (change its `key`) when the value changes to reset what is expanded.
 *
 * What is open is one set of paths kept here, at the root, so a single control can
 * open or close the whole tree: the button flips between **Expand all** and
 * **Collapse all** (it reads "Collapse all" once everything is open).
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "../../utils";
import { INITIAL_OPEN_DEPTH, branchPaths, isBranchValue } from "./jsonTreeUtils";

export interface JsonTreeProps {
  /** The parsed value to render. */
  value: unknown;
  /** Show the expand-all/collapse-all control. Default true. */
  controls?: boolean;
}

export default function JsonTree({ value, controls = true }: JsonTreeProps) {
  const branches = useMemo(() => branchPaths(value), [value]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        branches.filter((branch) => branch.depth < INITIAL_OPEN_DEPTH).map((branch) => branch.path),
      ),
  );

  const allExpanded = branches.length > 0 && branches.every((branch) => expanded.has(branch.path));

  const toggleAll = () => {
    setExpanded(allExpanded ? new Set() : new Set(branches.map((branch) => branch.path)));
  };

  const toggle = (path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-1">
      {controls && branches.length > 0 ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={toggleAll}
            className="rounded px-1 py-0.5 text-[10px] uppercase text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            {allExpanded ? "Collapse all" : "Expand all"}
          </button>
        </div>
      ) : null}
      <div className="font-mono text-[11px] leading-5">
        <JsonNode name={null} value={value} path="" expanded={expanded} onToggle={toggle} />
      </div>
    </div>
  );
}

function JsonNode({
  name,
  value,
  path,
  expanded,
  onToggle,
}: {
  name: string | null;
  value: unknown;
  path: string;
  expanded: ReadonlySet<string>;
  onToggle: (path: string) => void;
}) {
  if (!isBranchValue(value)) {
    return (
      <div className="flex gap-1">
        {name !== null ? <span className="text-muted-foreground">{name}:</span> : null}
        <JsonLeaf value={value} />
      </div>
    );
  }

  const open = expanded.has(path);
  const isArray = Array.isArray(value);
  const entries: Array<[string, unknown]> = isArray
    ? (value as unknown[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, unknown>);
  const brackets = isArray ? ["[", "]"] : ["{", "}"];

  return (
    <div>
      <button
        type="button"
        onClick={() => onToggle(path)}
        className="inline-flex items-center gap-1 rounded px-0.5 text-left hover:bg-muted/50"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
        )}
        {name !== null ? <span className="text-muted-foreground">{name}:</span> : null}
        <span className="text-foreground">{brackets[0]}</span>
        {open ? null : (
          <>
            <span className="text-muted-foreground">
              {entries.length} {isArray ? "items" : "keys"}
            </span>
            <span className="text-foreground">{brackets[1]}</span>
          </>
        )}
      </button>

      {open ? (
        <div className="ml-1.5 border-l border-border/40 pl-3">
          {entries.map(([key, child]) => (
            <JsonNode
              key={key}
              name={key}
              value={child}
              path={path === "" ? key : `${path}.${key}`}
              expanded={expanded}
              onToggle={onToggle}
            />
          ))}
          <div className="text-foreground">{brackets[1]}</div>
        </div>
      ) : null}
    </div>
  );
}

/** A leaf value, coloured by type. */
function JsonLeaf({ value }: { value: unknown }) {
  if (value === null) return <span className="text-muted-foreground">null</span>;
  if (typeof value === "string") {
    return <span className="break-all text-emerald-600">&quot;{value}&quot;</span>;
  }
  if (typeof value === "number") {
    return <span className="text-sky-600">{value}</span>;
  }
  if (typeof value === "boolean") {
    return <span className="text-amber-600">{String(value)}</span>;
  }
  return <span className={cn("text-muted-foreground")}>{String(value)}</span>;
}
