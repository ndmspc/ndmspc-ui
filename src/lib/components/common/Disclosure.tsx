/**
 * NDMSPC UI — `Disclosure`.
 *
 * A titled section that starts **closed**: the title *is* the button, and one click reveals what is under it.
 * It is for the things that are worth having and not worth the room they take until somebody asks for them —
 * a step's own **state** (the layer a drill landed on, the object a browser step picked), which is read at a
 * glance when wanted and in the way the rest of the time.
 *
 * The title is drawn the way the other section headings in the app are (`text-[10px] uppercase`, muted), with
 * the same chevron the JSON tree and the steps use, so a closed section reads as something that opens rather
 * than as an empty one.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

export interface DisclosureProps {
  /** What the section is called — the button, and nothing else is shown while it is closed. */
  title: string;
  /** Whether it starts open. Closed unless a caller says otherwise. */
  defaultOpen?: boolean;
  /** What the section holds, shown once it is open. */
  children: ReactNode;
}

export default function Disclosure({
  title,
  defaultOpen = false,
  children,
}: DisclosureProps): ReactNode {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((shown) => !shown)}
        title={open ? `Hide the ${title.toLowerCase()}` : `Show the ${title.toLowerCase()}`}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded px-0.5 text-left text-[10px] tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground"
      >
        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0" />
        )}
        {title}
      </button>
      {open ? children : null}
    </div>
  );
}
