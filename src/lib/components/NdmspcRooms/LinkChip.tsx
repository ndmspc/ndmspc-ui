/**
 * NDMSPC UI — one link, as a chip.
 *
 * The label says which link it is, clicking puts it in the clipboard, and hovering says what will be
 * copied. What a reader usually wants from one of these is it *copied* — into a terminal, a notebook,
 * a message — rather than read.
 *
 * Shared by the rooms view's detail pane and the room's own info panel, so the two offer the same
 * links the same way.
 */
import { Copy } from "lucide-react";

import { cn } from "../../utils";

export interface LinkChipProps {
  /** Which link this is (`Page`, `API`, `WebSocket`). */
  label: string;
  /** What the chip will copy, said in full — the tooltip. */
  title: string;
  /** Whether this chip is the one just copied. */
  copied: boolean;
  onCopy: () => void;
}

export default function LinkChip({ label, title, copied, onCopy }: LinkChipProps) {
  return (
    <button
      type="button"
      onClick={onCopy}
      title={title}
      aria-label={`Copy the ${label} link`}
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors",
        copied
          ? "border-emerald-500/40 text-emerald-600"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      <Copy className="h-3 w-3" />
      {copied ? "copied" : label}
    </button>
  );
}
