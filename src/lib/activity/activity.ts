/**
 * NDMSPC UI — global activity state.
 *
 * A small store of the operations the app is currently waiting on, driven from
 * wherever the wait starts. The room session registers one for every websocket
 * call it makes, and the app-wide overlay renders the oldest while it is in
 * flight. Framework-agnostic, like `boot/bootSplash.ts`: the store knows nothing
 * about React, and any part of an app can drive it.
 */
import { randomUUID } from "../compatibility/cryptoCompatibility";

/** One operation in flight. */
export interface NdmspcActivity {
  /** Stable id, so the caller can end exactly what it began. */
  id: string;
  /**
   * The wait in one title: what it is about, then what is happening to it — `Room · opening`,
   * `Tool · reshape`. The overlay adds the ellipsis, so this is written without one.
   */
  label: string;
  /** Optional one-line context (the tool and the path it acts on); "" when there is none. */
  detail: string;
  /**
   * One short sentence under the title, saying what is going on. New information rather than a second
   * telling of the title, and in words a user who knows nothing about the app's insides can read — no
   * `pod`, `socket`, `token` or `server`. Empty for the generic sentence.
   */
  describe: string;
  /** When it started (epoch ms), for the elapsed readout. */
  startedAt: number;
  /**
   * Cancels the operation, when it can be cancelled. The overlay offers a Cancel button only for an
   * operation that carries one.
   */
  cancel?: (() => void) | undefined;
}

/** What the overlay renders. */
export interface NdmspcActivityState {
  /** Everything in flight, oldest first. */
  operations: NdmspcActivity[];
  /** The operation the overlay shows — the oldest — or null when nothing is running. */
  active: NdmspcActivity | null;
}

/** What {@link beginActivity} is told. */
export interface NdmspcActivityOptions {
  label: string;
  detail?: string;
  describe?: string;
  /** How to cancel the operation, when it can be cancelled. */
  cancel?: () => void;
}

/** The handle a caller keeps to update or end what it began. */
export interface NdmspcActivityHandle {
  readonly id: string;
  /** Replace the label, detail and/or explanation while it runs. */
  update(patch: { label?: string; detail?: string; describe?: string }): void;
  /** Remove it from the store. Safe to call more than once. */
  end(): void;
}

type Listener = () => void;

// Insertion order is the order they started, so the first entries are the oldest.
const operations = new Map<string, NdmspcActivity>();
const listeners = new Set<Listener>();

let state: NdmspcActivityState = Object.freeze({ operations: [], active: null });

function rebuild(): void {
  const list = [...operations.values()];
  state = Object.freeze({ operations: list, active: list[0] ?? null });
  for (const listener of listeners) listener();
}

/** Registers an operation as in flight; end it with the returned handle. */
export function beginActivity(options: NdmspcActivityOptions): NdmspcActivityHandle {
  const id = randomUUID();
  operations.set(
    id,
    Object.freeze({
      id,
      label: options.label,
      detail: options.detail ?? "",
      describe: options.describe ?? "",
      startedAt: Date.now(),
      cancel: options.cancel,
    }),
  );
  rebuild();

  return {
    id,
    update(patch) {
      const current = operations.get(id);
      if (current === undefined) return;
      const next = { ...current };
      if (patch.label !== undefined) next.label = patch.label;
      if (patch.detail !== undefined) next.detail = patch.detail;
      if (patch.describe !== undefined) next.describe = patch.describe;
      operations.set(id, Object.freeze(next));
      rebuild();
    },
    end() {
      if (operations.delete(id)) rebuild();
    },
  };
}

/** Current state; the reference only changes when the state does. */
export function getActivityState(): NdmspcActivityState {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeActivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Ends every operation in flight.
 *
 * What the operations belonged to is gone - the room's process died and came back - so waiting on
 * them is waiting on nothing, and the app-wide overlay they drive has to be cleared with them. The
 * callers are not told: their requests are rejected separately (see `NdmspcWsClient.cancelAll`),
 * and each finishes by ending the activity it began.
 */
export function endAllActivity(): void {
  if (operations.size === 0) return;
  operations.clear();
  rebuild();
}
