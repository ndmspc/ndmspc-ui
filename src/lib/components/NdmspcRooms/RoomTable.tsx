/**
 * NDMSPC UI — room list table.
 *
 * Presentational: rows are clickable and reflect the router's state, including
 * the creation phases a room goes through while the router prepares it.
 */
import { AlertTriangle, Loader2 } from "lucide-react";
import { useSyncExternalStore } from "react";

import {
  acknowledgedSignature,
  errorSignature,
  subscribeAcknowledged,
} from "../../rooms/acknowledgedErrors";
import type { NdmspcRoomInfo } from "../../rooms/types";
import { cn } from "../../utils";
import {
  formatAge,
  resourcesLabel,
  resourcesTitle,
  roomExpiry,
  roomExpiryTitle,
  roomState,
} from "./format";
import type { RoomStateTone } from "./format";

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
  /**
   * The room somebody just came back from, if any: it reads as active until the router reports the
   * pod it started (see `usedRooms` in NdmspcRooms), and its cell says why.
   */
  justUsedRoom?: string;
  /** The router's idle TTL in seconds (`0` = rooms are kept indefinitely), for the expiry tooltip. */
  ttl?: number;
  /**
   * The deployment's current image tag: a room on another one is due an update, and the table says so
   * where its tag is shown (the Update action in the detail pane is what acts on it).
   */
  currentTag?: string;
}

export default function RoomTable({
  rooms,
  selected,
  now,
  onSelect,
  showOwner = false,
  justUsedRoom = "",
  ttl = 0,
  currentTag = "",
}: RoomTableProps) {
  const columns = columnTemplate(showOwner);
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* Both axes scroll in one container, so the header travels sideways with the rows and stays
          put while they scroll down; the pane itself fills its height (`h-full`) rather than growing
          to fit the list, or the rows would be clipped instead of scrolled. */}
      <div className="min-h-0 w-full flex-1 overflow-auto">
        <div className="flex min-h-full w-full flex-col">
          <div
            className={cn(
              "sticky top-0 z-10 grid gap-2 border-b border-border bg-background px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
              columns,
            )}
          >
            <span>Room</span>
            {showOwner ? <span>Owner</span> : null}
            <span>State</span>
            <span>Pods</span>
            <span title="The pod profile the room was created at">Profile</span>
            <span title="The image tag the room runs">Image</span>
            <span title="The most the room's containers may use: their limits">Resources max</span>
            {/* When the idle sweep takes a room is what a user acts on; how long ago the router was last
                asked about it is the tooltip. */}
            <span title="When the idle sweep takes the room, unless it is asked about again or it is in use (a room with a running pod is never swept)">
              Expires
            </span>
          </div>
          <div className="min-h-0 flex-1">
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
                  currentTag={currentTag}
                  selected={index === selected}
                  showOwner={showOwner}
                  justUsed={room.room !== "" && room.room === justUsedRoom}
                  onClick={() => onSelect(index)}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The grid the header and every row share: one track per column, in the order
 * they render — room, [owner], state, pods, profile, image, resources, seen. Kept in one
 * place because a track that only one of the two knows about shifts every cell
 * after it.
 *
 * Every track carries a minimum as well as its share. A cell that truncates has
 * no min-content width, so plain `fr` tracks shrink away to nothing on a narrow
 * screen and the columns become unreadable; the minimums hold each one open, and
 * the table scrolls sideways once they no longer fit instead of crushing the
 * text. Owner and state are short words, so their floors stay small; the expires
 * one is the longest cell ("deleted in 1h 5m"), so it gets the widest.
 */
function columnTemplate(showOwner: boolean): string {
  return showOwner
    ? "grid-cols-[minmax(7rem,1.5fr)_minmax(4.5rem,0.8fr)_minmax(4.5rem,0.8fr)_minmax(3rem,0.4fr)_minmax(4.5rem,0.6fr)_minmax(4.5rem,0.7fr)_minmax(6rem,1fr)_minmax(8rem,1fr)]"
    : "grid-cols-[minmax(7rem,1.7fr)_minmax(4.5rem,0.9fr)_minmax(3rem,0.4fr)_minmax(4.5rem,0.6fr)_minmax(4.5rem,0.7fr)_minmax(6rem,1fr)_minmax(8rem,1fr)]";
}

function RoomRow({
  room,
  now,
  ttl,
  currentTag,
  selected,
  showOwner,
  justUsed = false,
  onClick,
}: {
  room: NdmspcRoomInfo;
  now: number;
  ttl: number;
  currentTag: string;
  selected: boolean;
  showOwner: boolean;
  justUsed?: boolean;
  onClick: () => void;
}) {
  // For a room still being created, "seen" is how long its creation has run.
  const seenAt = room.preparing && room.startedAt > 0 ? room.startedAt : room.lastSeen;
  // A room off the deployment's current tag: the Update action can bring it up to date.
  const imageTag = room.imageTag ?? "";
  const dueUpdate = imageTag !== "" && currentTag !== "" && imageTag !== currentTag;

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
      <RoomState
        room={room}
        now={now}
        justUsed={justUsed}
        tour={selected ? "rooms-state" : undefined}
      />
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
      {/* The tag the room runs. The router reports the image and its tag on its own, so this
          column shows the tag and the detail pane shows the whole reference. A room off the
          deployment's current tag is marked here, where its tag is, as the one worth updating. */}
      <span
        className={cn(
          "truncate",
          dueUpdate ? "font-medium text-amber-600" : "text-muted-foreground",
        )}
        title={
          dueUpdate
            ? `${room.image ?? imageTag} — the deployment is on ${currentTag}: Update rolls this room onto it`
            : room.image !== undefined && room.image !== ""
              ? room.image
              : ""
        }
      >
        {imageTag !== "" ? imageTag : "–"}
      </span>
      {/* What the room may use, from its Service: known while it is scaled to
          zero too, which is when the number matters most. */}
      <span className="truncate text-muted-foreground" title={resourcesTitle(room.resources)}>
        {resourcesLabel(room.resources)}
      </span>
      {/* When the router sweeps it, unless it is asked about again or it is in use. A room being
          created is never swept, so that cell keeps saying how long its creation has been running;
          one that is running says how long it has been in use - and since when - rather than counting
          down to a deadline it does not have. The tooltip carries the full reading. */}
      <span
        className={cn("truncate", room.preparing ? "text-muted-foreground" : "text-foreground")}
        title={roomExpiryTitle(room, now)}
      >
        {room.preparing ? formatAge(seenAt, now) : roomExpiry(room, ttl, now)}
      </span>
    </button>
  );
}

/**
 * A room's state, and why its container last died when it did: a room the kernel killed is worth
 * telling apart from one that merely went idle, and the state column is where a user looks. The
 * marker rides inside this cell — the grid has no track of its own for it, and a cell only a row
 * knows about would shift every cell after it.
 *
 * The word and its colour come from `roomState`, which the detail pane and the room's own info panel
 * read too, so the three say the same thing about the same room.
 */
function RoomState({
  room,
  now,
  justUsed = false,
  tour,
}: {
  room: NdmspcRoomInfo;
  now: number;
  justUsed?: boolean;
  /** `data-tour` anchor for the tutorial, set on the selected row's cell so a step can point at it. */
  tour?: string;
}) {
  const state = roomState(room);
  // The death last acknowledged for this room, read through the store so the marker clears when it is
  // acknowledged (a plain derived call would be memoised on the room id — see the module).
  const ackSignature = useSyncExternalStore(
    subscribeAcknowledged,
    () => acknowledgedSignature(room.room),
    () => acknowledgedSignature(room.room),
  );
  // Held active because somebody just came back from it: say why, since the router has not reported
  // that pod yet and the word on its own would look like something the cluster said.
  const hint = justUsed
    ? "You were just in this room; the cluster has not reported its pod yet"
    : state.hint;
  return (
    <span
      className="inline-flex items-center gap-1"
      {...(tour === undefined ? {} : { "data-tour": tour })}
    >
      <span
        className={cn("inline-flex items-center gap-1", stateClass(state.tone))}
        title={hint === "" ? undefined : hint}
      >
        {state.tone === "busy" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        {state.label}
      </span>
      {room.lastError !== undefined && ackSignature !== errorSignature(room.lastError) ? (
        <span className="text-destructive" title={lastErrorTitle(room, now)}>
          <AlertTriangle className="h-3 w-3" />
        </span>
      ) : null}
    </span>
  );
}

/** How each tone is drawn. One word means one state, whichever surface is showing it. */
function stateClass(tone: RoomStateTone): string {
  switch (tone) {
    case "failed":
      return "text-destructive";
    case "active":
      return "text-emerald-600";
    case "idle":
      return "text-muted-foreground";
    case "busy":
    case "waiting":
    case "unknown":
      return "text-amber-600";
  }
}

/** What a killed room's marker says: the router's sentence, and how long ago it happened. */
function lastErrorTitle(room: NdmspcRoomInfo, now: number): string {
  const noted = room.lastError;
  if (noted === undefined) return "";
  return noted.at > 0 ? `${noted.message} (${formatAge(noted.at, now)})` : noted.message;
}
