/**
 * NDMSPC UI — `NdmspcActivityOverlay`.
 *
 * The app-wide block shown while the room is answering a websocket call. Every tool invocation the
 * session makes registers an activity (see `activity/`), and this renders the oldest one: a modal that
 * names the action, says the work is happening on the server and the answer arrives over the socket,
 * and counts the seconds since it started.
 *
 * It is deliberately hard to leave — no close button, outside presses and Escape are ignored — because
 * the point is that nothing can be done until the room answers (or the request times out). The one way
 * out is the **Cancel** button, offered for an operation that can be cancelled (see `activity/`).
 *
 * One block over the whole window, rather than one clipped to the panes: a screen that is only partly
 * dimmed reads as "the rest is still yours to click", whatever it actually does. What the room is doing
 * — the System Stats block its info panel shows, which the block now covers — is repeated inside the
 * modal instead (see `room/readings`), so it stays in front of the reader without splitting the screen.
 *
 * Render it once, near the root of the app.
 */
import { Loader2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { NdmspcActivity } from "../../activity";
import { getActivityState, subscribeActivity } from "../../activity";
import { getRoomReadings, subscribeRoomReadings } from "../../room/readings";
import RoomServerStats from "../NdmspcRoom/RoomServerStats";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

/**
 * How long an operation must run before the modal appears. A call that answers within this window
 * (a group/session switch, a folder expand) never flashes a dialog; a real run is well past it.
 */
const OVERLAY_DELAY_MS = 300;

/** Props for {@link NdmspcActivityOverlay}. */
export interface NdmspcActivityOverlayProps {
  /** How long an operation must run before the modal appears, in milliseconds. Defaults to 300. */
  delayMs?: number;
}

export default function NdmspcActivityOverlay({
  delayMs = OVERLAY_DELAY_MS,
}: NdmspcActivityOverlayProps) {
  const state = useSyncExternalStore(subscribeActivity, getActivityState, getActivityState);
  const activeId = state.active?.id ?? null;
  // The operation the dialog is currently on screen for, set by the delay timer below — so a call
  // that answers within the window never shows one. When the oldest operation ends, the next takes
  // over on its own timer.
  const [shownId, setShownId] = useState<string | null>(null);

  useEffect(() => {
    if (activeId === null) return;
    const timer = window.setTimeout(() => setShownId(activeId), delayMs);
    return () => window.clearTimeout(timer);
  }, [activeId, delayMs]);

  if (state.active === null || state.active.id !== shownId) return null;
  // Keyed on the operation: a new one starts a fresh dialog (and a fresh elapsed count).
  return (
    <BlockingDialog key={state.active.id} activity={state.active} count={state.operations.length} />
  );
}

function BlockingDialog({ activity, count }: { activity: NdmspcActivity; count: number }) {
  const elapsed = useElapsed(activity.startedAt);
  // The room's readings are published by its session (see room/readings): this dialog is app-wide, so
  // it cannot reach the session's snapshot to ask for them itself.
  const readings = useSyncExternalStore(subscribeRoomReadings, getRoomReadings, getRoomReadings);

  return (
    <Dialog
      open
      modal
      disablePointerDismissal
      // Escape is the other way a modal closes; keep it open until the operation ends.
      onOpenChange={(_open, details) => details.preventUnmountOnClose()}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-[10000]"
        className="z-[10000] sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
            {activity.label}…
          </DialogTitle>
          <DialogDescription>
            {/* What the caller says it is doing; the generic fallback adds only what is true of every
                wait, rather than telling the caller's own story a second time. */}
            {activity.describe !== "" ? activity.describe : "This can take a moment."}
          </DialogDescription>
        </DialogHeader>

        {/* What the room is doing, in the same block the room's own info panel shows as "System Stats"
            — its readings are behind this dialog, and this block is the fuller answer to "is it busy,
            is it about to run out of memory". */}
        <RoomServerStats heartbeat={readings.heartbeat} stats={readings.stats} />

        <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
          {activity.detail === "" ? null : (
            <span className="min-w-0 break-all font-mono" title={activity.detail}>
              {activity.detail}
            </span>
          )}
          <span className="ml-auto shrink-0 tabular-nums">{formatElapsed(elapsed)}</span>
        </div>

        {count > 1 ? (
          <p className="text-[11px] text-muted-foreground">+{count - 1} more waiting…</p>
        ) : null}

        {/* Only an operation that can be cancelled offers the button; the rest is a pure wait. */}
        {activity.cancel === undefined ? null : (
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => activity.cancel?.()}>
              Cancel
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Milliseconds since `startedAt`, ticking once a second while it is mounted. */
function useElapsed(startedAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, now - startedAt);
}

/** Elapsed time, coarse: seconds under a minute, then minutes and seconds, then hours and minutes. */
function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}
