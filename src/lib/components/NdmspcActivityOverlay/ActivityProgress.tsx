/**
 * NDMSPC UI — what a wait looks like: the room's readings, what it is doing, how long, and the way out.
 *
 * Rendered in two places — the app-wide modal, and inline in the run dialog while it is open (see
 * `activity/host`) — so a run watched from the combination reads exactly as the modal would, and the two
 * cannot drift apart.
 */
import { useSyncExternalStore } from "react";

import type { NdmspcActivity } from "../../activity";
import { getRoomReadings, subscribeRoomReadings } from "../../room/readings";
import RoomServerStats from "../NdmspcRoom/RoomServerStats";
import { Button } from "../ui/button";
import { DialogFooter } from "../ui/dialog";
import { formatElapsed, useElapsed } from "./elapsed";

/** Props for {@link ActivityProgress}. */
export interface ActivityProgressProps {
  /** The wait being shown. */
  activity: NdmspcActivity;
  /** How many waits its source has (for the "+N more waiting" line). */
  count: number;
  /**
   * Hides a wait that has no Cancel — a remote one the viewer cannot stop, or a local one that carries
   * its own close; undefined when there is nothing to close.
   */
  close?: (() => void) | undefined;
  /**
   * Where it is rendered: the modal keeps its own footer bar, the run dialog's panel takes a plain row,
   * since it sits inside a bordered section of its own.
   */
  variant?: "modal" | "inline";
}

export default function ActivityProgress({
  activity,
  count,
  close,
  variant = "inline",
}: ActivityProgressProps) {
  const elapsed = useElapsed(activity.startedAt);
  // The room's readings are published by its session (see room/readings): a host is app-wide, so it
  // cannot reach the session's snapshot to ask for them itself.
  const readings = useSyncExternalStore(subscribeRoomReadings, getRoomReadings, getRoomReadings);

  // Cancel when the wait can be stopped; else Close (a wait the viewer cannot stop — a remote job, or
  // a local one that leaves its work behind), which hides it. A wait with neither is a pure wait.
  const out =
    activity.cancel !== undefined ? (
      <Button type="button" variant="outline" size="sm" onClick={() => activity.cancel?.()}>
        Cancel
      </Button>
    ) : close !== undefined ? (
      <Button type="button" variant="outline" size="sm" onClick={close}>
        Close
      </Button>
    ) : null;

  return (
    <>
      {/* What the room is doing, in the same block the room's own info panel shows as "System Stats" —
          the fuller answer to "is it busy, is it about to run out of memory". */}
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

      {out === null ? null : variant === "modal" ? (
        <DialogFooter>{out}</DialogFooter>
      ) : (
        <div className="flex justify-end">{out}</div>
      )}
    </>
  );
}
