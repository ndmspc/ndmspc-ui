/**
 * NDMSPC UI — room list table.
 *
 * Presentational: rows are clickable and reflect the router's state, including
 * the creation phases a room goes through while the router prepares it.
 */
import { AlertTriangle, Loader2 } from "lucide-react";

import type { NdmspcRoomInfo } from "../../rooms/types";
import { cn } from "../../utils";
import { formatAge, formatExpiry, resourcesLabel, resourcesTitle } from "./format";

export interface RoomTableProps {
  rooms: NdmspcRoomInfo[];
  selected: number;
  now: number;
  onSelect: (index: number) => void;
  /**
   * Whether to show whose room each one is. The owner is only interesting to whoever may see rooms
   * that are not theirs, so a view of one's own rooms leaves the column out.
   */
  showOwner?: boolean;
  /** The router's idle TTL in seconds (`0` = rooms are kept indefinitely), for the expiry tooltip. */
  ttl?: number;
}

export default function RoomTable({
  rooms,
  selected,
  now,
  onSelect,
  showOwner = false,
  ttl = 0,
}: RoomTableProps) {
  const columns = columnTemplate(showOwner);
  return (
    <div className="flex min-h-0 w-full flex-col">
      <div
        className={cn(
          "grid gap-2 border-b border-border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
          columns,
        )}
      >
        <span>Room</span>
        {showOwner ? <span>Owner</span> : null}
        <span>State</span>
        <span>Pods</span>
        <span title="The pod profile the room was created at">Profile</span>
        <span title="The most the room's containers may use: their limits">Resources max</span>
        {/* When the idle sweep takes a room is what a user acts on; how long ago the router was last
            asked about it is the tooltip. */}
        <span title="When the idle sweep takes the room, unless something asks about it again">
          Expires
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {rooms.length === 0 ? (
          <p className="px-3 py-10 text-center text-xs text-muted-foreground">
            No rooms yet — create one.
          </p>
        ) : (
          rooms.map((room, index) => (
            <RoomRow
              key={room.name || room.room}
              room={room}
              now={now}
              ttl={ttl}
              selected={index === selected}
              showOwner={showOwner}
              onClick={() => onSelect(index)}
            />
          ))
        )}
      </div>
    </div>
  );
}

/**
 * The grid the header and every row share: one track per column, in the order
 * they render — room, [owner], state, pods, profile, resources, seen. Kept in one
 * place because a track that only one of the two knows about shifts every cell
 * after it.
 */
function columnTemplate(showOwner: boolean): string {
  return showOwner
    ? "grid-cols-[1.3fr_1.2fr_1fr_0.4fr_0.6fr_1fr_0.6fr]"
    : "grid-cols-[1.7fr_1.1fr_0.4fr_0.6fr_1fr_0.7fr]";
}

function RoomRow({
  room,
  now,
  ttl,
  selected,
  showOwner,
  onClick,
}: {
  room: NdmspcRoomInfo;
  now: number;
  ttl: number;
  selected: boolean;
  showOwner: boolean;
  onClick: () => void;
}) {
  // For a room still being created, "seen" is how long its creation has run.
  const seenAt = room.preparing && room.startedAt > 0 ? room.startedAt : room.lastSeen;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "grid w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors",
        columnTemplate(showOwner),
        selected ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
      )}
    >
      <span className="truncate font-medium text-foreground">{room.room}</span>
      {showOwner ? (
        // A room created before ownership existed, or by nobody identifiable, has none: "-" says
        // that rather than leaving the cell looking truncated.
        <span className="truncate text-muted-foreground" title={room.owner ?? ""}>
          {room.owner ? room.owner : "-"}
        </span>
      ) : null}
      <RoomState room={room} now={now} />
      <span
        className={cn(
          "tabular-nums",
          room.preparing || room.replicas === 0 ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {room.preparing ? "–" : room.replicas}
      </span>
      {/* The size the room was created at. A deployment that offers no profiles says nothing rather
          than leaving the cell looking truncated, and the column stays for the one that does. */}
      <span
        className="truncate text-muted-foreground"
        title={
          room.profile !== undefined && room.profile !== "" ? resourcesTitle(room.resources) : ""
        }
      >
        {room.profile !== undefined && room.profile !== "" ? room.profile : "–"}
      </span>
      {/* What the room may use, from its Service: known while it is scaled to
          zero too, which is when the number matters most. */}
      <span className="truncate text-muted-foreground" title={resourcesTitle(room.resources)}>
        {resourcesLabel(room.resources)}
      </span>
      {/* When the router sweeps it, unless something asks about it again. A room being created is
          never swept, so that cell keeps saying how long its creation has been running. */}
      <span
        className={cn("truncate", room.preparing ? "text-muted-foreground" : "text-foreground")}
        title={room.preparing ? "creating" : `last seen ${formatAge(room.lastSeen, now)}`}
      >
        {room.preparing ? formatAge(seenAt, now) : formatExpiry(room.lastSeen, ttl, now)}
      </span>
    </button>
  );
}

/**
 * A room's state, and why its container last died when it did: a room the kernel killed is worth
 * telling apart from one that merely went idle, and the state column is where a user looks. The
 * marker rides inside this cell — the grid has no track of its own for it, and a cell only a row
 * knows about would shift every cell after it.
 */
function RoomState({ room, now }: { room: NdmspcRoomInfo; now: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <StateOf room={room} />
      {room.lastError !== undefined ? (
        <span className="text-destructive" title={lastErrorTitle(room, now)}>
          <AlertTriangle className="h-3 w-3" />
        </span>
      ) : null}
    </span>
  );
}

/** What a killed room's marker says: the router's sentence, and how long ago it happened. */
function lastErrorTitle(room: NdmspcRoomInfo, now: number): string {
  const noted = room.lastError;
  if (noted === undefined) return "";
  return noted.at > 0 ? `${noted.message} (${formatAge(noted.at, now)})` : noted.message;
}

function StateOf({ room }: { room: NdmspcRoomInfo }) {
  if (room.preparing) {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600">
        <Loader2 className="h-3 w-3 animate-spin" />
        preparing
      </span>
    );
  }
  if (room.error !== "" || room.state === "failed") {
    // Both causes are worth naming: "failed" hides the scheduler refusing the pod as well as a
    // container that keeps dying, and the second one is a room that needs a bigger profile.
    return (
      <span className="text-destructive">
        {room.code === "no_capacity"
          ? "no capacity"
          : room.code === "container_error"
            ? "killed"
            : "failed"}
      </span>
    );
  }
  if (room.ready) {
    return room.active ? (
      <span className="text-emerald-600">active</span>
    ) : (
      <span className="text-muted-foreground">idle</span>
    );
  }
  return <span className="text-amber-600">pending</span>;
}
