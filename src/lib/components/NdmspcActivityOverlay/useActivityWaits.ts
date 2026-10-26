/**
 * NDMSPC UI — the wait to show, from both sources, and the way out of it.
 *
 * Two hosts render the same wait: the app-wide modal (`NdmspcActivityOverlay`) and, while it is open,
 * the run dialog, which watches what it started (see `activity/host`). They have to agree on *which*
 * wait that is, on when it is worth showing at all, and on how a wait is closed — so the rules live
 * here, once, rather than being repeated by each of them.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

import { getActivityState, subscribeActivity } from "../../activity";
import { getRoomBusy, subscribeRoomBusy } from "../../room/busy";
import type { NdmspcOverlayPick } from "./pick";
import { pickActivity } from "./pick";

/** What a host renders: the wait itself, and how a viewer gets out of it. */
export interface NdmspcActivityWaits {
  /** The wait to render, or null when there is none (or it is still too new to be worth showing). */
  shown: NdmspcOverlayPick | null;
  /**
   * The way out of a wait that has no Cancel — a local one that carries its own Close, or a remote one
   * the viewer cannot stop; undefined when there is nothing to offer.
   */
  close: (() => void) | undefined;
}

/**
 * The wait to show, after its delay — an operation that answers within that window (a group switch, a
 * folder expand) never flashes anything; a real run is well past it. An operation that carries its own
 * `delayMs` decides for itself (`0` shows it at once).
 *
 * A remote wait the viewer closed stays closed **for that job**: the id is remembered until it leaves
 * the broadcast, so it does not come back on the next heartbeat.
 */
export function useActivityWaits(delayMs: number): NdmspcActivityWaits {
  const local = useSyncExternalStore(subscribeActivity, getActivityState, getActivityState);
  const remote = useSyncExternalStore(subscribeRoomBusy, getRoomBusy, getRoomBusy);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set<string>());

  const pending = pickActivity(local, remote, dismissed);
  const activeId = pending?.activity.id ?? null;
  const waitMs = pending?.activity.delayMs ?? delayMs;
  // The operation the host is on screen for, set by the delay timer below, so an operation that answers
  // within the window never shows one. When the oldest operation ends, the next takes over.
  const [shownId, setShownId] = useState<string | null>(null);
  useEffect(() => {
    if (activeId === null) return;
    const timer = window.setTimeout(() => setShownId(activeId), waitMs);
    return () => window.clearTimeout(timer);
  }, [activeId, waitMs]);

  if (pending === null || pending.activity.id !== shownId) {
    return { shown: null, close: undefined };
  }

  // A local wait may carry its own Close (work that cannot be stopped but is the viewer's to leave).
  // A remote wait with no Cancel is the viewer's own to dismiss (a guest cannot stop the room's work).
  // Closing the remote one also drops dismissals for jobs the room no longer lists, so the set stays
  // small on its own.
  const close =
    pending.source === "local"
      ? pending.activity.close
      : pending.activity.cancel === undefined
        ? () =>
            setDismissed((current) => {
              const live = new Set(remote.map((one) => one.id));
              const kept = new Set([...current].filter((id) => live.has(id)));
              kept.add(pending.activity.id);
              return kept;
            })
        : undefined;

  return { shown: pending, close };
}
