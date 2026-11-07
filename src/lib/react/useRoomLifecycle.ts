/**
 * NDMSPC UI — watch the room this page is in, from inside it.
 *
 * A viewer sitting in a room has no view of the router: the room's own websocket talks to the room, and
 * the router's push socket belongs to the rooms list. So the page asks the router about **its own room**
 * on a timer, and reports what changed — the room was deleted, or rolled onto another revision.
 *
 * Three rules make that safe to run in every open room:
 *
 * - **A failed read is not a deletion.** A router that is down, slow or refuses says nothing about the
 *   room; only a successful answer with `exists: false` counts, and it has to arrive
 *   {@link GONE_CONFIRMATIONS} times before anyone is thrown out.
 * - **Nothing is polled while nobody is looking.** The timer stops with the document hidden and a
 *   visible page checks again at once, so a room left in a background tab costs nothing.
 * - **Only a room that came from a router is watched.** A bare `/api` URL has no id to ask about.
 */
import { useEffect, useRef } from "react";

import { GONE_CONFIRMATIONS, lifecycleOf, shouldWatchRoom } from "../rooms/lifecycle";
import type { RoomLifecycleBaseline, RoomLifecycleEvent } from "../rooms/lifecycle";
import type { NdmspcRoomClient } from "../rooms/NdmspcRoomClient";

/** How often the router is asked, in milliseconds. */
export const DEFAULT_LIFECYCLE_POLL_MS = 10_000;

export interface RoomLifecycleOptions {
  /** The router client. `null` turns the watch off (no router to ask). */
  client: NdmspcRoomClient | null;
  /** The room to ask about. `""` turns it off (a room entered by its own `/api` URL). */
  room: string;
  /** How often to ask. Defaults to {@link DEFAULT_LIFECYCLE_POLL_MS}. */
  pollMs?: number;
  /**
   * Ask right now, whatever the timer is doing.
   *
   * Used when the room's socket gives up: "it did not answer" becomes "it was deleted" as soon as the
   * router says so.
   */
  checkNow?: boolean;
  /** Called for each change. `gone` is reported once; `rolled` may fire again on a later roll. */
  onEvent: (event: RoomLifecycleEvent) => void;
}

/**
 * Watches the room for as long as the component is mounted.
 *
 * The callback is kept in a ref, so a host that passes an inline function does not restart the timer on
 * every render.
 */
export function useRoomLifecycle({
  client,
  room,
  pollMs = DEFAULT_LIFECYCLE_POLL_MS,
  checkNow = false,
  onEvent,
}: RoomLifecycleOptions): void {
  const handler = useRef(onEvent);
  // Updated in an effect rather than during render: the timer reads it from a callback, and writing a
  // ref while rendering is what React's compiler rules forbid. Declared before the polling effect so it
  // has the current callback before the first read.
  useEffect(() => {
    handler.current = onEvent;
  }, [onEvent]);

  // What the last successful answer said, how many said the room was gone in a row, and whether that
  // has already been reported (the redirect follows, so it is said once).
  const baseline = useRef<RoomLifecycleBaseline | null>(null);
  const gone = useRef(0);
  const goneReported = useRef(false);
  /**
   * The current watcher's "ask now". Held in a ref so the effect that pulls on the socket's give-up can
   * reach the same read-and-decide path as the timer, rather than a second copy of it.
   */
  const pull = useRef<(() => void) | null>(null);

  // Whether this room is one to watch at all — false for the default single-room server, which has no
  // room id (and no `room/status` to answer).
  const watching = shouldWatchRoom(client !== null, room);

  useEffect(() => {
    if (client === null || !watching) return;
    baseline.current = null;
    gone.current = 0;
    goneReported.current = false;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;

    const clear = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    /** One answer, applied. Shared by the timer and a pull, so the rules live in one place. */
    const apply = (answer: Awaited<ReturnType<NdmspcRoomClient["status"]>>) => {
      if (cancelled) return;
      const outcome = lifecycleOf(baseline.current, answer);
      baseline.current = outcome.baseline;
      if (outcome.event === null) {
        gone.current = 0;
        return;
      }
      if (outcome.event.type === "gone") {
        gone.current += 1;
        // One answer can be stale; two a poll apart cannot both be wrong about a Service that exists.
        if (gone.current < GONE_CONFIRMATIONS || goneReported.current) return;
        goneReported.current = true;
        handler.current(outcome.event);
        return;
      }
      gone.current = 0;
      handler.current(outcome.event);
    };

    /** Asks the router once, then schedules the next ask. Never throws. */
    const read = async (): Promise<void> => {
      if (cancelled || inFlight) return;
      inFlight = true;
      // No `try`/`finally`: the React compiler cannot lower one (and it is not needed here — the answer
      // is applied in the `then`, and a rejected read simply schedules the next ask).
      await client
        .status(room)
        .then((answer) => {
          apply(answer);
        })
        .catch(() => {
          // A router that cannot be read says nothing about the room; try again next tick.
        });
      inFlight = false;
      schedule();
    };

    /** The next read, unless the page is in the background or the room is already known to be gone. */
    const schedule = () => {
      clear();
      if (cancelled || goneReported.current) return;
      if (typeof document !== "undefined" && document.hidden) return;
      timer = setTimeout(() => void read(), pollMs);
    };

    const onVisibility = () => {
      if (cancelled) return;
      if (document.hidden) clear();
      else if (timer === null) void read();
    };

    pull.current = () => void read();

    // First ask straight away, so a page opened on a room that is already gone says so at once.
    void read();
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clear();
      pull.current = null;
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [client, room, pollMs, watching]);

  // A pull from the host (the socket gave up): ask now rather than waiting out the interval.
  const firstPull = useRef(true);
  useEffect(() => {
    if (firstPull.current) {
      firstPull.current = false;
      return;
    }
    if (checkNow) pull.current?.();
  }, [checkNow]);
}

export default useRoomLifecycle;
