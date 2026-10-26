/**
 * NDMSPC UI — `NdmspcActivityOverlay`.
 *
 * The app-wide block shown while the room is answering a websocket call. It has two sources, and shows
 * the first that has anything:
 *
 *  - the client's own operations (see `activity/`), registered by every tool invocation the session
 *    makes — it renders the oldest one; and
 *  - the room's actions in flight (see `room/busy`), so a viewer who did **not** start the work sees the
 *    same dialog — what is running and since when — rather than only the small "working" chip.
 *
 * Either way it is a modal that names the action, says the work is happening on the server and the answer
 * arrives over the socket, and counts the seconds since it started. It is deliberately hard to leave —
 * outside presses and Escape are ignored. The ways out are the **Cancel** button (offered for an
 * operation that can be cancelled, i.e. the client's own, or a remote one seen by an owner) and, for a
 * wait the viewer cannot cancel, a **Close** that hides it for the rest of that job — or, for the
 * client's own operation, runs the close its caller attached (leaving a download to finish, say).
 *
 * One block over the whole window, rather than one clipped to the panes: a screen that is only partly
 * dimmed reads as "the rest is still yours to click", whatever it actually does. What the room is doing
 * — the System Stats block its info panel shows, which the block now covers — is repeated inside the
 * modal instead (see `ActivityProgress`), so it stays in front of the reader without splitting the screen.
 *
 * While a view is showing the waits itself it stands down: the run dialog hosts them in its own panel (see
 * `activity/host`), and a modal over the combination would cover the very steps being watched.
 *
 * Render it once, near the root of the app.
 */
import { Loader2 } from "lucide-react";
import { useSyncExternalStore } from "react";

import type { NdmspcActivity } from "../../activity";
import { activityHosted, subscribeActivityHost } from "../../activity";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import ActivityProgress from "./ActivityProgress";
import { useActivityWaits } from "./useActivityWaits";

/**
 * How long an operation must run before the modal appears. A call that answers within this window
 * (a group/session switch, a folder expand) never flashes a dialog; a real run is well past it.
 */
export const OVERLAY_DELAY_MS = 300;

/** Props for {@link NdmspcActivityOverlay}. */
export interface NdmspcActivityOverlayProps {
  /** How long an operation must run before the modal appears, in milliseconds. Defaults to 300. */
  delayMs?: number;
}

export default function NdmspcActivityOverlay({
  delayMs = OVERLAY_DELAY_MS,
}: NdmspcActivityOverlayProps) {
  // A view showing the waits itself (the run dialog) keeps this modal out of the way: two tellings of one
  // wait, one of them over the combination, is what makes a run started there feel bolted on.
  const hosted = useSyncExternalStore(subscribeActivityHost, activityHosted, activityHosted);
  const { shown, close } = useActivityWaits(delayMs);

  if (hosted || shown === null) return null;
  // Keyed on the operation: a new one starts a fresh dialog (and a fresh elapsed count).
  return (
    <BlockingDialog
      key={shown.activity.id}
      activity={shown.activity}
      count={shown.count}
      close={close}
    />
  );
}

function BlockingDialog({
  activity,
  count,
  close,
}: {
  activity: NdmspcActivity;
  count: number;
  close?: (() => void) | undefined;
}) {
  return (
    <Dialog
      open
      modal
      disablePointerDismissal
      // Escape is the other way a modal closes; keep it open until the operation ends (or Close).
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

        <ActivityProgress activity={activity} count={count} close={close} variant="modal" />
      </DialogContent>
    </Dialog>
  );
}
