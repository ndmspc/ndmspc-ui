/**
 * NDMSPC UI — the Help trigger.
 *
 * A small, tucked control in the corner that opens the Help panel (and, from
 * there, replays the tour). It carries the `data-tour="help"` anchor, so the
 * tour's last step can point at it.
 */
import { HelpCircle } from "lucide-react";

import { cn } from "../../utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";

export interface NdmspcTourTriggerProps {
  onClick: () => void;
  className?: string;
}

export default function NdmspcTourTrigger({ onClick, className }: NdmspcTourTriggerProps) {
  return (
    <TooltipProvider delay={300}>
      <div data-tour="help" className={cn("fixed right-4 bottom-4 z-[9990]", className)}>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Help"
                onClick={onClick}
                className="shadow-lg"
              />
            }
          >
            <HelpCircle className="h-4 w-4" />
          </TooltipTrigger>
          <TooltipContent>Help — tour and tool reference</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
