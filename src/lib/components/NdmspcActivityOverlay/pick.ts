/**
 * NDMSPC UI — which wait the activity overlay shows.
 *
 * Kept out of the component so the choice is unit-tested without a DOM: the client's own operation
 * first (its Cancel is its own request's), else the room's oldest one the viewer has not dismissed.
 */
import type { NdmspcActivity, NdmspcActivityState } from "../../activity";

/** The wait the overlay shows, and where it came from. */
export interface NdmspcOverlayPick {
  /** The operation to render. */
  activity: NdmspcActivity;
  /** How many waits the source has (for the "+N more" line). */
  count: number;
  /** Whether it is this client's own work or the room's. */
  source: "local" | "remote";
}

/** The wait to show, or null when there is nothing to show. */
export function pickActivity(
  local: NdmspcActivityState,
  remote: NdmspcActivity[],
  dismissed: ReadonlySet<string>,
): NdmspcOverlayPick | null {
  if (local.active !== null) {
    return { activity: local.active, count: local.operations.length, source: "local" };
  }
  const visible = remote.filter((one) => !dismissed.has(one.id));
  if (visible.length === 0) return null;
  return { activity: visible[0], count: visible.length, source: "remote" };
}
