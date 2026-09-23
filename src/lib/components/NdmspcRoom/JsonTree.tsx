/**
 * NDMSPC UI — a small collapsible JSON tree.
 *
 * Renders a parsed JSON value with expandable objects/arrays and type-coloured
 * leaves, so a websocket frame's payload can be read at a glance. Remount it
 * (change its `key`) when the value changes to reset what is expanded.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";

import { cn } from "../../utils";

export interface JsonTreeProps {
  /** The parsed value to render. */
  value: unknown;
}

export default function JsonTree({ value }: JsonTreeProps) {
  return (
    <div className="font-mono text-[11px] leading-5">
      <JsonNode name={null} value={value} depth={0} />
    </div>
  );
}

function JsonNode({ name, value, depth }: { name: string | null; value: unknown; depth: number }) {
  // The first couple of levels are open, so a payload shows its shape at once.
  const [open, setOpen] = useState(depth < 2);

  const isArray = Array.isArray(value);
  const isBranch = isArray || (typeof value === "object" && value !== null);

  if (!isBranch) {
    return (
      <div className="flex gap-1">
        {name !== null ? <span className="text-muted-foreground">{name}:</span> : null}
        <JsonLeaf value={value} />
      </div>
    );
  }

  const entries: Array<[string, unknown]> = isArray
    ? (value as unknown[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, unknown>);
  const brackets = isArray ? ["[", "]"] : ["{", "}"];

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((expanded) => !expanded)}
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
            <JsonNode key={key} name={key} value={child} depth={depth + 1} />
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
