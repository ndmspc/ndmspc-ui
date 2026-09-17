import * as React from "react";
import { Info } from "lucide-react";

export function InfoTooltip({ description }: { description: string }) {
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });

  const handleMouseEnter = (e: React.MouseEvent) => {
    setPos({ x: e.clientX, y: e.clientY });
    setOpen(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    setPos({ x: e.clientX, y: e.clientY });
  };

  return (
    <span className="relative inline-block align-middle">
      <button
        type="button"
        tabIndex={0}
        className="ml-1 p-0.5 rounded-full hover:bg-muted/40 focus:bg-muted/40 focus:outline-none"
        aria-label="Show info"
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setOpen(false)}
        onFocus={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setPos({ x: rect.left + rect.width / 2, y: rect.bottom });
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
      >
        <Info className="w-3 h-3 text-muted-foreground" />
      </button>
      {open && (
        <div
          className="fixed z-[9999] px-2 py-1 rounded bg-background border border-border text-xs shadow-lg min-w-[120px] max-w-xs whitespace-pre-line normal-case pointer-events-none"
          style={{ left: pos.x + 12, top: pos.y + 12 }}
        >
          {description}
        </div>
      )}
    </span>
  );
}
