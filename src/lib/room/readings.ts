/**
 * NDMSPC UI — the room's latest readings, for surfaces that are not inside the room view.
 *
 * A room's CPU and memory are read from its heartbeats, which a session turns into statistics (see
 * `NdmspcRoomSession`). The room's own bar shows them as chips, but the wait dialog belongs to the app
 * — it locks the whole window while a tool runs — so it cannot reach a session's snapshot to ask. The
 * session publishes what it has here instead, and anything showing a wait reads the last reading.
 *
 * One reading is enough: a room has one active session's worth of readings on screen at a time, and
 * they are replaced as they arrive.
 */
import type { NdmspcServerStats } from "./types";

/** What the room last reported. */
export interface NdmspcRoomReadings {
  /** The rates derived from successive heartbeats, or null until two have arrived. */
  stats: NdmspcServerStats | null;
  /** The last heartbeat itself (what the memory reading is made of), or null. */
  heartbeat: Record<string, unknown> | null;
}

const EMPTY: NdmspcRoomReadings = { stats: null, heartbeat: null };

let readings: NdmspcRoomReadings = EMPTY;
const listeners = new Set<() => void>();

/** What the room last reported. */
export function getRoomReadings(): NdmspcRoomReadings {
  return readings;
}

/** Subscribe to it; returns the unsubscribe. */
export function subscribeRoomReadings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Publish the latest reading — called by the session as heartbeats are sampled. */
export function publishRoomReadings(next: NdmspcRoomReadings): void {
  if (next.stats === readings.stats && next.heartbeat === readings.heartbeat) return;
  readings = next;
  for (const listener of listeners) listener();
}

/** Forget the reading: nothing is connected, so there is nothing to show. */
export function clearRoomReadings(): void {
  publishRoomReadings(EMPTY);
}
