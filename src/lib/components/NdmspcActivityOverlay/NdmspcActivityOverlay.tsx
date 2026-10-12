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
 * remote wait the viewer cannot cancel, a **Close** that hides it for the rest of that job.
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
import { getRoomBusy, subscribeRoomBusy } from "../../room/busy";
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
import { pickActivity } from "./pick";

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
  const local = useSyncExternalStore(subscribeActivity, getActivityState, getActivityState);
  const remote = useSyncExternalStore(subscribeRoomBusy, getRoomBusy, getRoomBusy);
  // Remote waits the viewer closed. *Close sticks for that job*: the id stays dismissed until it leaves
  // the broadcast, so the dialog does not come back on every heartbeat.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set<string>());

  const shown = pickActivity(local, remote, dismissed);
  const activeId = shown?.activity.id ?? null;
  // The operation the dialog is currently on screen for, set by the delay timer below — so a call that
  // answers within the window never shows one. When the oldest operation ends, the next takes over.
  const [shownId, setShownId] = useState<string | null>(null);

  useEffect(() => {
    if (activeId === null) return;
    const timer = window.setTimeout(() => setShownId(activeId), delayMs);
    return () => window.clearTimeout(timer);
  }, [activeId, delayMs]);

  if (shown === null || shown.activity.id !== shownId) return null;
  // A remote wait with no Cancel is the viewer's own to close (a guest cannot stop the room's work).
  // Closing also drops dismissals for jobs the room no longer lists, so the set stays small on its own.
  const close =
    shown.source === "remote" && shown.activity.cancel === undefined
      ? () =>
          setDismissed((current) => {
            const live = new Set(remote.map((one) => one.id));
            const kept = new Set([...current].filter((id) => live.has(id)));
            kept.add(shown.activity.id);
            return kept;
          })
      : undefined;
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
  const elapsed = useElapsed(activity.startedAt);
  // The room's readings are published by its session (see room/readings): this dialog is app-wide, so
  // it cannot reach the session's snapshot to ask for them itself.
  const readings = useSyncExternalStore(subscribeRoomReadings, getRoomReadings, getRoomReadings);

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

        {/* Cancel when the wait can be stopped; else Close (a remote wait the viewer cannot cancel) —
            hides it for the rest of that job. A wait with neither is a pure wait. */}
        {activity.cancel !== undefined ? (
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => activity.cancel?.()}>
              Cancel
            </Button>
          </DialogFooter>
        ) : close !== undefined ? (
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={close}>
              Close
            </Button>
          </DialogFooter>
        ) : null}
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
