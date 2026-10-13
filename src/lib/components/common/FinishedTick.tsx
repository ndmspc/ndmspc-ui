/**
 * NDMSPC UI — `FinishedTick`, the mark a subject that has been walked to its end carries.
 *
 * A list of tours is a list of things a user is part-way through, so the tick answers the one question it
 * raises — which of these are behind me. It is drawn in the same green the app uses for its "this one is
 * live" dot (see `TreeRow`), and worded the same wherever it appears.
 */
import { Check } from "lucide-react";

export default function FinishedTick() {
  return (
    <span
      className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500"
      title="Finished"
    >
      <Check className="h-2.5 w-2.5" />
    </span>
  );
}
