import * as React from "react";
import { Info } from "lucide-react";

export function InfoTooltip({ description }: { description: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative inline-block align-middle">
      <button
        type="button"
        tabIndex={0}
        className="ml-1 p-0.5 rounded-full hover:bg-muted/40 focus:bg-muted/40 focus:outline-none"
        aria-label="Show info"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <Info className="w-3 h-3 text-muted-foreground" />
      </button>
      {open && (
        <div
          className="fixed z-[9999] left-1/2 -translate-x-1/2 mt-2 px-2 py-1 rounded bg-background border border-border text-xs shadow-lg min-w-[120px] max-w-xs whitespace-pre-line normal-case"
          style={{ top: '60px' }}
        >
          {description}
        </div>
      )}
    </span>
  );
}
