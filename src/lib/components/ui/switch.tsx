/**
 * NDMSPC UI — switch.
 *
 * A Base UI `Switch` in the library's styling: one boolean, with the thumb's travel saying which way it
 * is. Used where a setting has exactly two states and the caller wants a control rather than a choice
 * of buttons.
 */
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "../../utils";

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors outline-none",
        "bg-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "data-[checked]:bg-primary",
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block size-3 rounded-full bg-background shadow-sm ring-0 transition-transform",
          "translate-x-0.5 data-[checked]:translate-x-3.5",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
