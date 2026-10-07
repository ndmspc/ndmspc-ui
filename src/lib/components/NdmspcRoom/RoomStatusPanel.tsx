/**
 * NDMSPC UI — the room's own info panel.
 *
 * The router's account of the room this view is in: whose it is, its revision and size, what it may
 * use, when it was last touched, and why its container last died. Opened from the room's name.
 *
 * The rooms list's detail pane shows the same fields from the same answer (`room_list`), so the two
 * cannot disagree - this is that pane's content for the room you are already inside, read on demand
 * rather than polled.
 *
 * The router answers with the rooms its caller may see: its owner, or every room for an admin. A room
 * that is not in the answer is reported as such rather than as an empty panel, because "the router
 * does not show it to you" and "the room holds nothing" are different things.
 */
import { Info, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useSyncExternalStore, useState, type ReactNode } from "react";

import { NdmspcRoomClient } from "../../rooms/NdmspcRoomClient";
import {
  acknowledgedSignature,
  acknowledgeDeath,
  errorSignature,
  subscribeAcknowledged,
} from "../../rooms/acknowledgedErrors";
import type { NdmspcRoomInfo } from "../../rooms/types";
import { cn } from "../../utils";
import {
  expiryTime,
  formatAge,
  formatClock,
  resourceRange,
  roomExpiry,
  roomState,
} from "../NdmspcRooms/format";
import { Button } from "../ui/button";

export interface RoomStatusPanelProps {
  /** Room router base URL — what the room's `/api` sits under. */
  routerBase: string;
  /** Room id (the `?room=` value) to ask the router about. */
  roomId: string;
  /** Supplies the `Authorization` header; absent leaves the request anonymous. */
  getAuthHeaders?: () => Record<string, string>;
  /** The identity to assert (a user name), which the router matches a room's owner against. */
  owner?: string;
  /** The email to assert beside the owner, when the owner is not it. */
  email?: string;
  onClose: () => void;
}

/** What the last read answered, or why it did not. */
interface ReadState {
  loading: boolean;
  /** The room's row from the router's list, or `null` when it was not in it. */
  room: NdmspcRoomInfo | null;
  /** The router's idle TTL in seconds (`0` = rooms are kept until closed). */
  ttl: number;
  /** Whether the router answered this caller as an admin. */
  admin: boolean;
  error: string;
}

const INITIAL: ReadState = { loading: true, room: null, ttl: 0, admin: false, error: "" };

export default function RoomStatusPanel({
  routerBase,
  roomId,
  getAuthHeaders,
  owner = "",
  email = "",
  onClose,
}: RoomStatusPanelProps) {
  const [state, setState] = useState<ReadState>(INITIAL);
  const now = useNow();
  // The death last acknowledged for this room, read through the store so acknowledging it re-renders
  // (a plain derived call would be memoised on the room id and never re-read — see the module).
  const ackSignature = useSyncExternalStore(
    subscribeAcknowledged,
    () => acknowledgedSignature(roomId),
    () => acknowledgedSignature(roomId),
  );

  // Read on open, and again when the router, the room or the identity changes. The failure and the
  // "not listed" answer are kept apart, since one is worth retrying and the other is not.
  const read = useCallback(() => {
    const client = new NdmspcRoomClient({
      baseUrl: routerBase,
      ...(getAuthHeaders === undefined ? {} : { getAuthHeaders }),
      getOwner: () => owner,
      getOwnerEmail: () => email,
    });
    client
      .list()
      .then((answer) => {
        setState({
          loading: false,
          room: answer.rooms.find((room) => room.room === roomId) ?? null,
          ttl: answer.ttl,
          admin: answer.admin === true,
          error: "",
        });
      })
      .catch((error: unknown) => {
        setState({
          loading: false,
          room: null,
          ttl: 0,
          admin: false,
          error: error instanceof Error ? error.message : "Cannot reach the room router",
        });
      });
  }, [routerBase, roomId, getAuthHeaders, owner, email]);

  useEffect(() => {
    read();
  }, [read]);

  const room = state.room;
  // Why it died, unless the user has already acknowledged this death. The router re-derives it from
  // the pod on every read, so it cannot be cleared there; the acknowledgement is remembered per room.
  const death = room?.lastError;
  const deathAcknowledged = death !== undefined && ackSignature === errorSignature(death);
  const acknowledge = () => {
    if (death === undefined) return;
    acknowledgeDeath(roomId, errorSignature(death));
  };
  // The same words the rooms table uses for this room (this panel is that pane's content for the room
  // you are already inside), so the two cannot disagree - and what a room that is up is doing with its
  // pods is the word itself, so the pods row is only the count.
  const words = room === null ? null : roomState(room);
  const pods =
    words === null || words.tone === "busy" || words.tone === "waiting"
      ? "–"
      : `${room?.replicas ?? 0}`;

  return (
    /* The room's own panel shape - a card over the overlay the caller puts behind it - hung under the
       name that opens it, the way a menu hangs off its own button. */
    <div className="absolute left-0 top-full z-40 mt-2 flex max-h-[70vh] w-[24rem] max-w-[calc(100vw-1.5rem)] flex-col gap-3 overflow-auto rounded-lg border-2 border-border bg-card p-4 text-xs shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-bold uppercase text-foreground">
          <Info className="h-4 w-4" />
          Room Info
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Refresh room info"
            title="Refresh room info"
            onClick={() => {
              setState((current) => ({ ...current, loading: true }));
              read();
            }}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", state.loading && "animate-spin")} />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {state.error !== "" ? (
        <p className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-destructive">
          {state.error}
        </p>
      ) : state.loading ? (
        <p className="text-muted-foreground">Reading the router…</p>
      ) : room === null ? (
        <p className="text-muted-foreground">
          The router does not list this room for you. It lists the rooms you own
          {state.admin ? "" : " (an admin sees every room)"}, and a room it is not tracking is not
          listed at all.
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          <Row name="resource" value={room.name} />
          <Row
            name="owner"
            value={room.owner !== undefined && room.owner !== "" ? room.owner : "–"}
          />
          <Row name="revision" value={room.revision !== "" ? room.revision : "–"} />
          <Row name="state" value={words?.label ?? "–"} />
          {words?.tone === "busy" ? (
            <Row name="phase" value={room.phase !== "" ? room.phase : "service"} />
          ) : null}
          <Row name="pods" value={pods} />
          {room.profile !== undefined && room.profile !== "" ? (
            <Row name="profile" value={room.profile} />
          ) : null}
          <Row name="cpu" value={resourceRange(room.resources, "cpu")} />
          <Row name="memory" value={resourceRange(room.resources, "memory")} />
          <Row name="last seen" value={formatAge(room.lastSeen, now)} />
          <Row name="expires" value={expiryValue(room, state.ttl, now)} />
          {room.error !== "" ? <Row name="error" value={room.error} danger /> : null}
        </div>
      )}

      {/* Why it died last, when it did: the kernel kills a room that outgrows its limit, so this is
          the one account of it - the room itself never gets to say. Acknowledging it hides it; a
          later death - a different notice - shows again. */}
      {death !== undefined && !deathAcknowledged ? (
        <div className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium text-destructive">
              {death.reason} · exit {death.exitCode}
              {death.restarts > 0 ? ` · restarted ${death.restarts}×` : ""}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="-mr-1 -mt-1 shrink-0 text-destructive"
              onClick={acknowledge}
              title="Acknowledge and clear"
              aria-label="Acknowledge and clear this notice"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <p className="mt-0.5 text-destructive">{death.message}</p>
        </div>
      ) : null}

      {room?.code === "no_capacity" ? (
        <p className="text-muted-foreground">
          {words?.tone === "waiting"
            ? "Waiting for cluster resources — the room comes up on its own once there is room for it."
            : "Free capacity on the cluster, or lower the room's requests."}
        </p>
      ) : null}
    </div>
  );
}

/** `in 40m (16:40:00)`: the countdown, and the local time it lands on when there is one to name. A
 *  room in use has no such deadline, so it says how long it has been in use instead - `in use 12m
 *  (20:31:12)`, which `roomExpiry` words the same way for the table. */
function expiryValue(room: NdmspcRoomInfo, ttl: number, now: number): string {
  const phrase = roomExpiry(room, ttl, now);
  const at = room.active ? 0 : expiryTime(room.lastSeen, ttl);
  return at > 0 ? `${phrase} (${formatClock(at)})` : phrase;
}

/** Re-renders once a second, so the age and the expiry countdown stay accurate while it is open. */
function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** One field, in the shape the rooms detail pane uses. */
function Row({
  name,
  value,
  danger = false,
}: {
  name: string;
  value: ReactNode;
  danger?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <span className="w-20 shrink-0 text-muted-foreground">{name}</span>
      <span
        className={cn("min-w-0 flex-1 break-all", danger ? "text-destructive" : "text-foreground")}
      >
        {value}
      </span>
    </div>
  );
}
