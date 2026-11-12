/**
 * NDMSPC UI — popover.
 *
 * A Radix `Popover` in the library's styling: a small surface anchored to the control that opened it.
 * The date and time picker builds on it; anything else that needs a floating panel can use it the same
 * way (a menu hangs off its own button, a dialog owns the screen — a popover is the one in between).
 */
import { Popover as PopoverPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "../../utils";

function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
  className,
  align = "start",
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "bg-popover text-popover-foreground z-50 w-auto rounded-md border border-border/40 p-2 shadow-lg outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverContent, PopoverTrigger };
