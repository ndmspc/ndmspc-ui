/**
 * NDMSPC UI — room list table.
 *
 * Presentational: rows are clickable and reflect the router's state, including
 * the creation phases a room goes through while the router prepares it.
 */
import { AlertTriangle, Loader2, Lock, Trash2 } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import type { PointerEvent, ReactNode } from "react";

import { roomAutoUpdate } from "../../rooms/autoUpdate";
import {
  acknowledgedSignature,
  errorSignature,
  subscribeAcknowledged,
} from "../../rooms/acknowledgedErrors";
import type { NdmspcRoomInfo } from "../../rooms/types";
import { cn } from "../../utils";
import { Button } from "../ui/button";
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
  /** The rooms whose box is ticked, by id: the rows a delete-several would take. */
  checked?: readonly string[];
  /** Ticks one room, or clears it. */
  onCheck?: (room: string, on: boolean) => void;
  /** Ticks every room listed, or clears them all. */
  onCheckAll?: (on: boolean) => void;
  /**
   * The row's primary action: enter its room. Everything else done *to* the room is in the inspector
   * beside its details, so the table stays a list of rooms rather than a toolbar; delete is the one
   * exception, offered beside Enter for the room a user wants gone.
   */
  onEnter?: (room: NdmspcRoomInfo) => void;
  /** Deletes a row's room (the caller confirms first). */
  onDelete?: (room: NdmspcRoomInfo) => void;
  /** Whether a mutating action is in flight: the row's actions wait with it. */
  busy?: boolean;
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
  checked = [],
  onCheck,
  onCheckAll,
  onEnter,
  onDelete,
  busy = false,
}: RoomTableProps) {
  // How wide each column is, once somebody has dragged its edge. A column nobody has touched keeps its
  // share of the width instead (see `columnTemplate`), so the table still fills the pane.
  const [widths, setWidths] = useState<ColumnWidths>({});
  const held = useRef<{ key: ColumnKey; startX: number; startWidth: number } | null>(null);

  const resize: ColumnResize = {
    // The drag is relative to what is on screen, whatever track the column was given.
    start: (key) => (event) => {
      const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? MIN_COLUMN;
      held.current = { key, startX: event.clientX, startWidth: width };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    },
    move: (event) => {
      const drag = held.current;
      if (drag === null) return;
      const wanted = Math.round(drag.startWidth + event.clientX - drag.startX);
      setWidths((previous) => ({ ...previous, [drag.key]: Math.max(MIN_COLUMN, wanted) }));
    },
    end: (event) => {
      held.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* Both axes scroll in one container, so the header travels sideways with the rows and stays
          put while they scroll down; the pane itself fills its height (`h-full`) rather than growing
          to fit the list, or the rows would be clipped instead of scrolled. */}
      <div className="min-h-0 w-full flex-1 overflow-auto">
        <div className="flex min-h-full w-full flex-col">
          <div className="sticky top-0 z-10 border-b border-border bg-background text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {/* The tick-box is drawn beside the grid rather than in it: it is not a column of a room,
                and the header and the rows must keep sharing one template (see columnTemplate). */}
            <div className="flex items-center gap-2 px-3 py-1.5">
              <span className="flex w-3.5 shrink-0 items-center">
                <input
                  type="checkbox"
                  // A real checkbox, so a click, the keyboard and a screen reader all work; which of
                  // three states it is in (none, some, all) is not something the attribute can say.
                  className="h-3.5 w-3.5 accent-primary"
                  checked={checked.length > 0 && checked.length === rooms.length}
                  ref={(box) => {
                    if (box !== null)
                      box.indeterminate = checked.length > 0 && checked.length < rooms.length;
                  }}
                  disabled={rooms.length === 0}
                  onChange={(event) => onCheckAll?.(event.target.checked)}
                  aria-label="Select every room"
                  title="Select every room"
                />
              </span>
              <div
                className="grid flex-1 items-center gap-2"
                style={{ gridTemplateColumns: columnTemplate(widths, showOwner) }}
              >
                <HeaderCell column="room" resize={resize}>
                  Room
                </HeaderCell>
                {showOwner ? (
                  <HeaderCell column="owner" resize={resize}>
                    Owner
                  </HeaderCell>
                ) : null}
                <HeaderCell column="state" resize={resize}>
                  State
                </HeaderCell>
                <HeaderCell column="pods" resize={resize}>
                  Pods
                </HeaderCell>
                <HeaderCell
                  column="profile"
                  resize={resize}
                  hint="The pod profile the room was created at"
                >
                  Profile
                </HeaderCell>
                <HeaderCell column="version" resize={resize} hint="The image tag the room runs">
                  Version
                </HeaderCell>
                <HeaderCell
                  column="resources"
                  resize={resize}
                  hint="The most the room's containers may use: their limits"
                >
                  Resources max
                </HeaderCell>
                {/* The cell reads either way — how long the room has been in use, or how long until it is
                    swept — so the header has to cover both, and the tooltip says which is which. */}
                <HeaderCell
                  column="expires"
                  resize={resize}
                  hint="How long the room has been in use, or how long until the idle sweep takes it. A room with a running pod, or one still being created, is never swept."
                >
                  Lifetime
                </HeaderCell>
              </div>
              {/* The row actions are not a column of a room: the header keeps the same width so the
                  cells line up, and says nothing visible (the buttons name themselves). Pinned to the
                  right edge, so a narrow pane that scrolls its columns sideways still offers them. */}
              <span className="sticky right-0 z-20 flex w-[6.5rem] shrink-0 justify-end border-l border-border/50 bg-background pl-1">
                <span className="sr-only">Actions</span>
              </span>
            </div>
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
                  widths={widths}
                  selected={index === selected}
                  showOwner={showOwner}
                  justUsed={room.room !== "" && room.room === justUsedRoom}
                  checked={room.room !== "" && checked.includes(room.room)}
                  onCheck={onCheck}
                  onClick={() => onSelect(index)}
                  onEnter={onEnter}
                  onDelete={onDelete}
                  busy={busy}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The columns a room row shows, by key. What order they are drawn in is fixed (the header and the
 *  rows agree); how *wide* each one is, the user decides by dragging its edge. */
type ColumnKey =
  | "room"
  | "owner"
  | "state"
  | "pods"
  | "profile"
  | "version"
  | "resources"
  | "expires";

/** How wide each column is when nobody has resized it. */
type ColumnWidths = Partial<Record<ColumnKey, number>>;

/** The narrowest a column may be dragged: below this the header word itself no longer fits. */
const MIN_COLUMN = 56;

/**
 * The track each column takes by default: a share, and a floor under it. A cell that truncates has no
 * min-content width, so plain `fr` tracks shrink away to nothing on a narrow screen and the columns
 * become unreadable; the floors hold each one open, and the table scrolls sideways once they no longer
 * fit instead of crushing the text. Owner and state are short words, so their floors stay small; the
 * expires one is the longest cell ("deleted in 1h 5m"), so it gets the widest.
 */
const DEFAULT_TRACKS: Record<ColumnKey, string> = {
  room: "minmax(7rem,1.7fr)",
  owner: "minmax(4.5rem,0.8fr)",
  state: "minmax(4.5rem,0.9fr)",
  pods: "minmax(3rem,0.4fr)",
  profile: "minmax(4.5rem,0.6fr)",
  version: "minmax(4.5rem,0.7fr)",
  resources: "minmax(6rem,1fr)",
  expires: "minmax(8rem,1fr)",
};

/** The columns drawn, in the order the header and the rows both render them. */
const COLUMN_ORDER: readonly ColumnKey[] = [
  "room",
  "owner",
  "state",
  "pods",
  "profile",
  "version",
  "resources",
  "expires",
];

/**
 * The grid the header and every row share. Kept in one place because a track that only one of the two
 * knows about shifts every cell after it.
 *
 * A column the user has resized becomes that many pixels (with the floor still under it), and the
 * columns they have not keep their share — so the table still fills its width and the resized ones
 * hold the size they were given.
 */
function columnTemplate(widths: ColumnWidths, showOwner: boolean): string {
  return COLUMN_ORDER.filter((key) => key !== "owner" || showOwner)
    .map((key) => {
      const width = widths[key];
      return width === undefined
        ? DEFAULT_TRACKS[key]
        : `minmax(${MIN_COLUMN}px, ${Math.max(MIN_COLUMN, width)}px)`;
    })
    .join(" ");
}

/**
 * The drag that resizes a column: where it started, and how far it has moved since. One object for the
 * whole table, so only one column can be under the pointer at a time.
 */
interface ColumnResize {
  start: (key: ColumnKey) => (event: PointerEvent<HTMLSpanElement>) => void;
  move: (event: PointerEvent<HTMLSpanElement>) => void;
  end: (event: PointerEvent<HTMLSpanElement>) => void;
}

/**
 * A header cell, and the grip on its right edge that sets the column's width. The grip is a span: it is
 * a pointer gesture rather than a control, so it is not in the tab order.
 */
function HeaderCell({
  column,
  resize,
  hint,
  children,
}: {
  column: ColumnKey;
  resize: ColumnResize;
  /** What the word needs explaining with, when it needs any. */
  hint?: string;
  children: ReactNode;
}) {
  return (
    <span className="relative flex min-w-0 items-center" title={hint}>
      <span className="truncate">{children}</span>
      <span
        aria-hidden
        // `touch-none` so a touch drag resizes the column instead of scrolling the list under it.
        className="absolute top-0 -right-1 h-full w-2 cursor-col-resize touch-none select-none"
        onPointerDown={resize.start(column)}
        onPointerMove={resize.move}
        onPointerUp={resize.end}
        onPointerCancel={resize.end}
      />
    </span>
  );
}

function RoomRow({
  room,
  now,
  ttl,
  currentTag,
  widths,
  selected,
  showOwner,
  justUsed = false,
  checked = false,
  onCheck,
  onClick,
  onEnter,
  onDelete,
  busy = false,
}: {
  room: NdmspcRoomInfo;
  now: number;
  ttl: number;
  currentTag: string;
  widths: ColumnWidths;
  selected: boolean;
  showOwner: boolean;
  justUsed?: boolean;
  /** Whether this row's box is ticked (a delete-several would take it). */
  checked?: boolean;
  onCheck?: (room: string, on: boolean) => void;
  onClick: () => void;
  onEnter?: (room: NdmspcRoomInfo) => void;
  onDelete?: (room: NdmspcRoomInfo) => void;
  busy?: boolean;
}) {
  // For a room still being created, "seen" is how long its creation has run.
  const seenAt = room.preparing && room.startedAt > 0 ? room.startedAt : room.lastSeen;
  // A room off the deployment's current tag: the Update action can bring it up to date.
  const imageTag = room.imageTag ?? "";
  const dueUpdate = imageTag !== "" && currentTag !== "" && imageTag !== currentTag;
  // The row's action state, read from the same words the cells show. The row keeps the single Enter
  // action; a room that is not ready is entered from the inspector's "enter when active" option, not
  // from here, so the table stays a list of rooms rather than a set of queueing controls.
  const words = roomState(room);
  const noPods = words.tone === "busy" || words.tone === "waiting";
  const noCapacity = words.label === "no capacity";

  return (
    // The row is the box beside the room's own button, not one control: a checkbox inside a button is
    // not a control a browser can be asked to draw, and the two do different things anyway - the box
    // picks a room to delete, the row shows it in the pane.
    <div
      className={cn(
        // The row's height is the action buttons' (24px) plus this padding: 28px, the height the
        // text-only rows had before the actions moved here.
        "group flex items-center gap-2 px-3 py-0.5 text-xs transition-colors",
        selected ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
      )}
    >
      <span className="flex w-3.5 shrink-0 items-center">
        <input
          type="checkbox"
          className="h-3.5 w-3.5 accent-primary"
          checked={checked}
          onChange={(event) => onCheck?.(room.room, event.target.checked)}
          aria-label={`Select ${room.room}`}
          title={`Select ${room.room}`}
        />
      </span>
      <button
        type="button"
        onClick={onClick}
        className="grid flex-1 items-center gap-2 text-left"
        style={{ gridTemplateColumns: columnTemplate(widths, showOwner) }}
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
          {/* A room that will not roll itself: it is locked to the revision it runs, so the update it is
              due is one somebody has to ask for. Visible here, where its tag is. */}
          {roomAutoUpdate(room.room) ? null : (
            <Lock
              className="ml-1 inline-block h-3 w-3 shrink-0 text-muted-foreground"
              aria-label="Locked to this revision"
            />
          )}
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
      {/* Enter, and the one destructive shortcut beside it: a plain text button for entering, a trash
          icon for deleting (the caller confirms). Everything else done *to* the room is in the
          inspector. Always drawn (not hover-only), so a touch pointer and a keyboard reach them.
          Pinned to the right edge: when the pane is narrow the columns scroll sideways, and these must
          not be the thing that scrolls away. Its background matches the row's so the columns passing
          under it are hidden. */}
      <span
        className={cn(
          "sticky right-0 z-10 flex w-[5.75rem] shrink-0 items-center justify-end gap-0.5 border-l border-border/50 pl-1",
          selected ? "bg-accent" : "bg-background group-hover:bg-muted",
        )}
      >
        {onEnter ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busy || noPods}
            onClick={() => onEnter(room)}
            aria-label={`Enter ${room.room}`}
            title={
              room.preparing
                ? "The room is still being created — select it to enter when it is active"
                : noCapacity
                  ? (room.wakeError ?? "The cluster has no room to start this room right now")
                  : words.tone === "waiting"
                    ? "The room is waiting for cluster resources — select it to enter when it is active"
                    : `Enter ${room.room}`
            }
            // The walkthrough's "enter the room" step points at the selected row's button.
            {...(selected ? { "data-tour": "rooms-enter" } : {})}
          >
            Enter
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={busy}
            onClick={() => onDelete(room)}
            aria-label={`Delete ${room.room}`}
            title={`Delete ${room.room}`}
            className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </span>
    </div>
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
