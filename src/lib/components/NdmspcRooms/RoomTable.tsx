/**
 * NDMSPC UI — room list table.
 *
 * Presentational: rows are clickable and reflect the router's state, including
 * the creation phases a room goes through while the router prepares it.
 */
import { Loader2 } from "lucide-react";

import type { NdmspcRoomInfo } from "../../rooms/types";
import { cn } from "../../utils";
import { formatAge } from "./format";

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
}

export default function RoomTable({
  rooms,
  selected,
  now,
  onSelect,
  showOwner = false,
}: RoomTableProps) {
  const columns = showOwner
    ? "grid-cols-[1.3fr_1.3fr_1fr_0.5fr_0.8fr]"
    : "grid-cols-[1.7fr_1.1fr_0.5fr_0.9fr]";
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
        <span>Seen</span>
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

function RoomRow({
  room,
  now,
  selected,
  showOwner,
  onClick,
}: {
  room: NdmspcRoomInfo;
  now: number;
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
        showOwner
          ? "grid-cols-[1.3fr_1.3fr_1fr_0.5fr_0.8fr]"
          : "grid-cols-[1.7fr_1.1fr_0.5fr_0.9fr]",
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
      <RoomState room={room} />
      <span
        className={cn(
          "tabular-nums",
          room.preparing || room.replicas === 0 ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {room.preparing ? "–" : room.replicas}
      </span>
      <span className="tabular-nums text-muted-foreground">{formatAge(seenAt, now)}</span>
    </button>
  );
}

function RoomState({ room }: { room: NdmspcRoomInfo }) {
  if (room.preparing) {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600">
        <Loader2 className="h-3 w-3 animate-spin" />
        preparing
      </span>
    );
  }
  if (room.error !== "" || room.state === "failed") {
    // The scheduler refusing the pod is worth naming: "failed" hides the cause.
    return (
      <span className="text-destructive">
        {room.code === "no_capacity" ? "no capacity" : "failed"}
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
