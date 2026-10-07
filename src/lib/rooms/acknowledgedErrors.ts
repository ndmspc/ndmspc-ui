/**
 * NDMSPC UI — acknowledged room deaths.
 *
 * Why a room last died is derived from the cluster on every read: the router re-reads the pod's last
 * termination in `room/list` and `room/status`, so the notice comes straight back while the pod still
 * remembers the kill, and cannot be cleared where it is held. Acknowledging is therefore a view
 * concern — which death the user has already seen is remembered here, per room, and that notice is
 * hidden. A **new** death (a different signature) shows again.
 *
 * Read it through {@link subscribeAcknowledged} (`useSyncExternalStore`) rather than calling
 * `acknowledgedSignature` directly: the value lives outside React, so a plain call derived during
 * render is memoised on its arguments and never re-read after a dismissal.
 */
import type { NdmspcRoomLastError } from "./types";

const KEY_PREFIX = "ndmspc.ack.";

/** A stable identity for one death: the same reason, time, code and restart count is the same notice. */
export function errorSignature(error: NdmspcRoomLastError): string {
  return `${error.reason}:${error.at}:${error.exitCode}:${error.restarts}`;
}

/** The signature of the death last acknowledged for a room, or "" when none was. */
export function acknowledgedSignature(roomKey: string): string {
  if (roomKey === "") return "";
  try {
    return globalThis.localStorage?.getItem(KEY_PREFIX + roomKey) ?? "";
  } catch {
    return "";
  }
}

const listeners = new Set<() => void>();

/** Subscribes to acknowledgements, so a reader re-renders when one is made (`useSyncExternalStore`). */
export function subscribeAcknowledged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Remembers one room's death as acknowledged, and tells every reader to re-read it. */
export function acknowledgeDeath(roomKey: string, signature: string): void {
  if (roomKey === "") return;
  try {
    globalThis.localStorage?.setItem(KEY_PREFIX + roomKey, signature);
  } catch {
    // Storage unavailable (a private window): the notice is dismissed for this view only.
  }
  for (const listener of listeners) listener();
}
