/**
 * NDMSPC UI — room detail pane.
 *
 * Shows the selected room's fields, its client/WebSocket URLs (copyable) and the
 * cached `room_status` payload — the same information `ndmspc-room-tui` shows.
 */
import {
  ArrowUpCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  Info,
  PenLine,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, useState } from "react";

import {
  acknowledgedSignature,
  acknowledgeDeath,
  errorSignature,
  subscribeAcknowledged,
} from "../../rooms/acknowledgedErrors";
import type { NdmspcRoomEntry, NdmspcRoomInfo } from "../../rooms/types";
import { roomPageUrl, roomServingUrl, roomServingWsUrl } from "../../rooms/url";
import { cn } from "../../utils";
import LinkChip from "./LinkChip";
import JsonTree from "../common/JsonTree";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import {
  copyText,
  expiryTime,
  formatAge,
  formatClock,
  pendingAge,
  resourceRange,
  roomExpiry,
  roomState,
} from "./format";

/** How long a "copied" confirmation stays up before the chip offers its link again. */
const COPY_NOTICE_MS = 1600;

export interface RoomDetailProps {
  /** The room to inspect, or `null` when none is selected. */
  room: NdmspcRoomInfo | null;
  /** The router's base URL, for the links the pane hands out. */
  baseUrl: string;
  now: number;
  busy: boolean;
  onDelete: () => void;
  /**
   * Opens the update dialog for this room: rolling it onto a chosen image tag (a newer one to upgrade,
   * an older one to revert). When omitted, the detail pane offers no update action.
   */
  onUpdate?: () => void;
  /**
   * Enters the room: called with the room's `/api` URL (carrying `?room=<id>`
   * and, for a room that enforces access, the token of the selected level) and
   * the room it is for. When omitted, the detail pane offers no enter action.
   */
  onEnter?: (apiUrl: string, room: NdmspcRoomEntry) => void;
  /**
   * Writes this room's configuration to a file: the file it opened, the steps that were run, its size
   * and what is on screen - and nothing about the room, so it can be handed to somebody else. When
   * omitted, the detail pane offers no export action.
   */
  onExport?: () => void;
  /**
   * Edits the room: the size it runs at, and a config to put into it. When omitted, the detail pane
   * offers no edit action.
   */
  onEdit?: () => void;
  /**
   * Forgets the session this room would be restored from, so entering it starts empty. When omitted,
   * the detail pane offers no clear-session action.
   */
  onClearSession?: () => void;
  /**
   * Whether this room is queued to open as soon as the router reports it active - the inspector's
   * "enter when active" option, for a room that is preparing or waiting.
   */
  enterWhenActive?: boolean;
  /** Toggles that intent. Omitted when the pane cannot offer it. */
  onEnterWhenActiveChange?: (on: boolean) => void;
  /** Whether to show whose room it is (see `RoomTableProps.showOwner`). */
  showOwner?: boolean;
  /** The router's idle TTL in seconds (`0` = rooms are kept indefinitely). */
  ttl?: number;
  /**
   * The session this room would be restored from - what a backup stores for it - or `null` when it
   * has stored none. Read with the room's status, so the pane shows what it would come back as.
   */
  session?: unknown | null;
}

export default function RoomDetail({
  room,
  baseUrl,
  now,
  busy,
  onDelete,
  onUpdate,
  onEnter,
  onExport,
  onEdit,
  onClearSession,
  enterWhenActive = false,
  onEnterWhenActiveChange,
  showOwner = false,
  ttl = 0,
  session = null,
}: RoomDetailProps) {
  const [copied, setCopied] = useState("");
  /** The clear-it timer behind `copied`, so a second copy does not leave the first one's timer running. */
  const copiedTimer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
    },
    [],
  );
  // Which level the **links** are handed out at (the Share chips, and the page URL's own `?access=`):
  // read-only by default, because a link is handed to somebody else and the safe thing to give away is the
  // one that cannot change the room — handing out write access is the deliberate act.
  const [shareLevel, setShareLevel] = useState<"rw" | "ro">("ro");
  /** The level the room is entered at: read-write, since whoever presses Enter asked to come in and work. */
  const enterLevel: "rw" | "ro" = "rw";
  /** The state section is open by default: it is what the pane is for, and it can be folded away. */
  const [showState, setShowState] = useState(true);
  /** The links spelled out, for whoever needs to read one rather than just copy it. Folded by default,
   *  since the chips above already carry what they are for. */
  const [showLinks, setShowLinks] = useState(false);
  // The death last acknowledged for this room, read through the store so acknowledging it re-renders
  // (a plain derived call would be memoised on the room id and never re-read — see the module).
  const roomKey = room?.room ?? "";
  const ackSignature = useSyncExternalStore(
    subscribeAcknowledged,
    () => acknowledgedSignature(roomKey),
    () => acknowledgedSignature(roomKey),
  );

  if (room === null) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">
        Select a room to see its details.
      </div>
    );
  }

  // Why it died, unless the user has already acknowledged this death. The router re-derives it from
  // the pod on every read, so it cannot be cleared there; the acknowledgement is remembered per room.
  const death = room.lastError;
  const deathAcknowledged = death !== undefined && ackSignature === errorSignature(death);
  const acknowledge = () => {
    if (death === undefined) return;
    acknowledgeDeath(roomKey, errorSignature(death));
  };

  // The same word the table shows for this room, so the two cannot disagree about it. What a room
  // that is up is doing with its pods is the word itself (`active` / `idle`), so the pods row is only
  // the count.
  const words = roomState(room);
  /** Whether the room has no pod yet: it is being created, or waiting for one the cluster can place. */
  const noPods = words.tone === "busy" || words.tone === "waiting";
  /**
   * An idle room the router found nowhere to start. The Service is fine, so it still reads `idle`;
   * the capacity reading is an advisory shown beside it, not a reason to refuse entering.
   */
  const cannotStart = room.wakeable === false;
  /** The idle case of it: the room is not being started, there is simply nowhere to start it. */
  const idleButCannotStart = cannotStart && !room.active && room.state !== "pending";
  /**
   * A room that is preparing/waiting will become active by itself; an idle room with no capacity can
   * be entered as soon as capacity frees. Both can be queued from this pane; a startable idle room
   * has a working Enter, so it needs no queue.
   */
  const canEnterWhenActive =
    (noPods || idleButCannotStart) && onEnterWhenActiveChange !== undefined;
  const waitingFor = pendingAge(room, now);
  const pods = noPods ? "–" : String(room.replicas);
  // A room the router gave tokens to refuses traffic without one, so the links handed out carry the
  // token of the level being looked at: one room issues a read-write and a read-only link. The page
  // URL also carries that level (`?access=`), so whoever follows the link opens the room at it and
  // the app knows a read-only link without having to probe the token.
  const access = room.access;
  const token = access ? (shareLevel === "ro" ? access.ro : access.rw) : "";
  const pageUrl = roomPageUrl(baseUrl, room.room, token, access ? shareLevel : undefined);
  const apiUrl = roomServingUrl(baseUrl, room.room, token);
  const wsUrl = roomServingWsUrl(baseUrl, room.room, token);
  // Entering has its own token: what is handed out is read-only by default, but coming in to work is not
  // the same act as giving somebody a link, and the level can be switched from inside the room.
  const enterUrl = roomServingUrl(baseUrl, room.room, access ? access[enterLevel] : "");

  const copy = (key: string, value: string) => {
    void copyText(value).then((ok) => {
      if (!ok) return;
      setCopied(key);
      // "copied" is a moment, not a state: it clears itself, so the chip goes back to the link it
      // offers and a copy from minutes ago is not still being claimed. One timer for the pane, since
      // only one chip can be the last one copied.
      if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(""), COPY_NOTICE_MS);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-sm font-semibold text-foreground">{room.room}</h2>
        <div className="flex shrink-0 items-center gap-1">
          {/* Enters the room in this app (the caller loads the single-room view pointed at
              this `/api` URL) - the URL carries `?room=<id>` and the token of the level it is entered
              at, which is read-write: the links below are handed out read-only by default, but coming in
              to work is not the same act as giving somebody a link. A room the router is still creating,
              or one waiting for cluster resources, has nothing to enter yet, so the button waits with it:
              the state below says which of the two it is. The same action is on the room's row. */}
          {onEnter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || noPods}
              onClick={() =>
                onEnter(enterUrl, {
                  id: room.room,
                  name: room.name,
                  level: access ? enterLevel : null,
                  access,
                  // The room that opens names the version it is on from this; the room itself knows its
                  // build and not the image the router rolled it onto.
                  ...(room.image === undefined || room.image === "" ? {} : { image: room.image }),
                })
              }
              title={
                room.preparing
                  ? "The room is still being created — use “Enter when active” below"
                  : idleButCannotStart
                    ? (room.wakeError ?? "The cluster has no room to start this room right now")
                    : words.tone === "waiting"
                      ? "The room is waiting for cluster resources — use “Enter when active” below"
                      : "Enter the room"
              }
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Enter
            </Button>
          ) : null}
          {/* What is done *to* the room, in the order it is usually wanted: change what it runs at
              (size, and a config to put into it)… */}
          {onEdit ? (
            <DetailAction
              label="Edit room"
              disabled={busy || noPods}
              onClick={onEdit}
              icon={<PenLine className="h-3.5 w-3.5" />}
            />
          ) : null}
          {/* …then roll it onto another image: opens the tag picker. A room still being created or
              waiting for a pod has nothing to roll yet, so the button waits with it. */}
          {onUpdate ? (
            <DetailAction
              label="Update image"
              disabled={busy || noPods}
              onClick={onUpdate}
              icon={<ArrowUpCircle className="h-3.5 w-3.5" />}
            />
          ) : null}
          {/* Forget the session the room would replay, so entering it starts empty: what a backup
              stores for it (the `session` shown below) is dropped, the room itself is untouched. */}
          {onClearSession ? (
            <DetailAction
              label="Clear sessions"
              disabled={busy || session === undefined || session === null}
              onClick={onClearSession}
              icon={<Eraser className="h-3.5 w-3.5" />}
            />
          ) : null}
          {/* Write this room's configuration out to a file — the steps it holds, the file, the size. */}
          {onExport ? (
            <DetailAction
              label="Export"
              disabled={busy}
              onClick={onExport}
              icon={<Download className="h-3.5 w-3.5" />}
            />
          ) : null}
          <DetailAction
            label="Delete room"
            disabled={busy}
            onClick={onDelete}
            icon={<Trash2 className="h-3.5 w-3.5" />}
            danger
          />
        </div>
      </div>

      {canEnterWhenActive ? (
        <label className="flex items-start gap-2 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            className="mt-0.5 h-3.5 w-3.5 accent-primary"
            checked={enterWhenActive}
            onChange={(event) => onEnterWhenActiveChange?.(event.target.checked)}
          />
          <span>
            {idleButCannotStart ? "Enter when capacity frees" : "Enter when the room is active"}
            <span className="block text-[10px] text-muted-foreground/80">
              {idleButCannotStart
                ? "It opens here as soon as the cluster has room for it."
                : "It opens here as soon as the cluster reports it active."}
            </span>
          </span>
        </label>
      ) : null}

      <div className="flex flex-col gap-1">
        <Field name="resource" value={room.name} />
        {showOwner ? <Field name="owner" value={room.owner ? room.owner : "–"} /> : null}
        <Field name="revision" value={room.revision || "–"} />
        {/* The image it runs, tag included: the table shows only the tag. */}
        {room.image !== undefined && room.image !== "" ? (
          <Field name="image" value={room.image} />
        ) : null}
        <Field
          name="state"
          value={waitingFor !== "" ? `${words.label} · ${waitingFor}` : words.label}
        />
        {words.tone === "busy" ? <Field name="phase" value={room.phase || "service"} /> : null}
        {/* The wait itself: while the router is creating the room, how long it has been going (its
            own creation clock); once it is up, how long it took. The two together are what tells a
            slow start from a slow list - the row can say `preparing` after the router is ready. */}
        {room.preparing ? (
          <Field name="preparing" value={preparingValue(room, now)} />
        ) : room.startedIn !== undefined ? (
          <Field name="started in" value={`${room.startedIn}s`} />
        ) : null}
        <Field name="pods" value={pods} />
        {/* The size it was created at, and what that allows: request → limit. */}
        {room.profile !== undefined && room.profile !== "" ? (
          <Field name="profile" value={room.profile} />
        ) : null}
        <Field
          name="cpu"
          value={resourceRange(room.resources, "cpu")}
          info={<ResourceInfo name="cpu" />}
        />
        <Field
          name="memory"
          value={resourceRange(room.resources, "memory")}
          info={<ResourceInfo name="memory" />}
        />
        {/* While a room's pod is running the router moves its idle clock forward on every read - that
            is how a room in use keeps a full TTL for when it is left - so an age here could only ever
            read "0s ago" and would tick for no reason. "in use" is the same fact the expires row
            states, and the age is what an idle room has. */}
        <Field name="last seen" value={room.active ? "in use" : formatAge(room.lastSeen, now)} />
        {/* What "last seen" is for: the router sweeps a room that has gone the idle TTL without being
            asked about and without a pod running, so a room in use never expires. The countdown
            answers "do I need to do anything", the clock time "when is that" — and it
            is the browser's clock, which is the one the user has in front of them. */}
        <Field name="expires" value={expiryValue(room, ttl, now)} />
        {/* Only where a reason belongs: a waiting or failed room. A ready row may carry one from the
            last full read (a push between polls merges the live view), and showing it would name a
            failure that is over. */}
        {room.error !== "" && (words.tone === "failed" || words.tone === "waiting") ? (
          <Field
            name="error"
            value={room.error}
            danger={room.code !== "no_capacity"}
            warning={room.code === "no_capacity"}
          />
        ) : null}
      </div>

      {/* Why it died last, when it did: the kernel kills a room that outgrows its limit, so this is
          where the reason it stopped serving shows up. Acknowledging it hides it; a later death - a
          different notice - shows again. */}
      {death !== undefined && !deathAcknowledged ? (
        <div className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-[11px]">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium text-destructive">
              {death.reason} · exit {death.exitCode}
              {death.at > 0 ? ` · ${formatAge(death.at, now)}` : ""}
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
          {death.reason === "OOMKilled" ? (
            <p className="mt-0.5 text-muted-foreground">
              A bigger profile is what gives this room more memory.
            </p>
          ) : null}
        </div>
      ) : null}

      {idleButCannotStart || words.tone === "waiting" ? (
        <p className="rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-[11px] text-amber-700">
          {idleButCannotStart ? (
            <>
              This room is idle, but the cluster has nothing to start it with right now
              {room.wakeError !== undefined && room.wakeError !== ""
                ? ` — ${room.wakeError}.`
                : ". It starts by itself once capacity frees."}
            </>
          ) : (
            <>
              Waiting for cluster resources — free capacity on the cluster, or lower the room&apos;s
              requests. The room comes up on its own once there is room for it.
            </>
          )}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        {/* Which link to hand out is a choice made where the link is copied. A room that enforces
            nothing (an older one) reports no tokens, and then there is nothing to choose. */}
        {access ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">link</span>
            {/* Read-only first: it is what the links are handed out at unless somebody says otherwise, so
                the order reads as the default and then the deliberate departure from it. Named for who holds
                it (Owner/Guest) even though the roles are not enforced as roles yet. */}
            <Button
              type="button"
              size="sm"
              variant={shareLevel === "ro" ? "default" : "outline"}
              onClick={() => setShareLevel("ro")}
              title="A guest link: whoever follows it may only look at the room"
            >
              Guest
            </Button>
            <Button
              type="button"
              size="sm"
              variant={shareLevel === "rw" ? "default" : "outline"}
              onClick={() => setShareLevel("rw")}
              title="An owner link: whoever follows it may change the room"
            >
              Owner
            </Button>
          </div>
        ) : null}
        {/* The three ways in, as chips rather than three spelled-out URLs: they share one host and differ
            only in their path, so printing them was mostly repetition — and what a reader usually wants
            from them is the link in the clipboard, which is one click here. The URLs themselves are one
            step away (`links`), for whoever has to read one or paste it somewhere that is not a browser. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Share</span>
          <LinkChip
            label="Page"
            title={`page URL${access ? ` (${shareLevel})` : ""}: ${pageUrl}`}
            copied={copied === "page"}
            onCopy={() => copy("page", pageUrl)}
          />
          <LinkChip
            label="API"
            title={`api URL${access ? ` (${shareLevel})` : ""}: ${apiUrl}`}
            copied={copied === "api"}
            onCopy={() => copy("api", apiUrl)}
          />
          <LinkChip
            label="WebSocket"
            title={`websocket URL${access ? ` (${shareLevel})` : ""}: ${wsUrl}`}
            copied={copied === "ws"}
            onCopy={() => copy("ws", wsUrl)}
          />
          <button
            type="button"
            onClick={() => setShowLinks((wasOpen) => !wasOpen)}
            aria-expanded={showLinks}
            title="Show the URLs themselves"
            className="flex items-center gap-1 text-[11px] tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground"
          >
            {showLinks ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            links
          </button>
        </div>
        {showLinks ? (
          <div className="flex flex-col gap-2">
            <UrlField
              label={access ? `page URL (${shareLevel})` : "page URL"}
              value={pageUrl}
              copied={copied === "page"}
              onCopy={() => copy("page", pageUrl)}
            />
            <UrlField
              label={access ? `api URL (${shareLevel})` : "api URL"}
              value={apiUrl}
              copied={copied === "api"}
              onCopy={() => copy("api", apiUrl)}
            />
            <UrlField
              label={access ? `websocket URL (${shareLevel})` : "websocket URL"}
              value={wsUrl}
              copied={copied === "ws"}
              onCopy={() => copy("ws", wsUrl)}
            />
          </div>
        ) : null}
      </div>

      {/* What a backup would store for this room - its session: the file, the navigator, the
          drill-down - read from the room's own endpoint and shown as a tree, since it nests. Open by
          default, since it is the point of the section; collapsible, since it can be long. */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 border-t border-border pt-3">
        {/* The session is what a config holds, so the actions that write one and read one back sit
            here, beside it rather than up in the toolbar where they would look like room actions. */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowState((wasOpen) => !wasOpen)}
            aria-expanded={showState}
            title="what a backup stores for this room, read from the room's own /api"

            className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
          >
            {showState ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            sessions
          </button>
        </div>
        {/* Filled to the bottom of the pane rather than capped: a tree the height of the window is
            easier to read than a scrollbox inside one. The floor keeps it visible when the fields
            above need the room, and the root then scrolls. */}
        {showState ? (
          <div className="flex min-h-32 flex-1 overflow-auto rounded border border-border/40 bg-muted/20 p-2">
            {session === undefined ? (
              <p className="text-[11px] text-muted-foreground">
                Its session has not been read — it is read with the room list, and appears here once
                that has run.
              </p>
            ) : session === null ? (
              <p className="text-[11px] text-muted-foreground">
                This room has stored no session yet — one appears here once it has something to come
                back to (a file, a navigator state).
              </p>
            ) : (
              <JsonTree value={session} />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Field({
  name,
  value,
  danger = false,
  warning = false,
  info,
}: {
  name: string;
  value: string;
  danger?: boolean;
  /** A wait for cluster resources, not a failure: amber is visible without reading as an error. */
  warning?: boolean;
  /** Optional hint shown after the name, e.g. what the value's numbers mean. */
  info?: React.ReactNode;
}) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="flex w-24 shrink-0 items-center gap-1 text-muted-foreground">
        {name}
        {info}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 break-all",
          danger ? "text-destructive" : warning ? "text-amber-700" : "text-foreground",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * What a resource row's two numbers are: the request (what the room reserves) and the limit (the
 * most it may use). Driven by a click rather than a hover, so the explanation stays up while it is
 * read — and only one of them is open at a time, since the tooltip owns its own state.
 */
function ResourceInfo({ name }: { name: "cpu" | "memory" }) {
  const [open, setOpen] = useState(false);
  const label = name === "cpu" ? "CPU" : "Memory";

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
      }}
    >
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={`What the ${name} numbers mean`}
            aria-expanded={open}
            className="text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => setOpen((wasOpen) => !wasOpen)}
          >
            <Info className="h-3 w-3" />
          </button>
        }
      />
      <TooltipContent side="right" className="max-w-72 text-left leading-relaxed">
        <span>
          {label}: the first value is what the room reserves — its <strong>request</strong>, which
          the scheduler sets aside for it — and the second is the most it may use — its{" "}
          <strong>limit</strong>. So <code>500m → 2</code> is half a CPU reserved, up to two, and{" "}
          <code>512Mi → 2Gi</code> half a gigabyte of memory, up to two. One value alone means the
          room declares only that side, and a dash that it declares neither.
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

/** `in 30m (16:40:00)`: the countdown, and the local time it lands on when there is one to name. A
 *  room in use has no such deadline, so it says that instead. */
function expiryValue(room: NdmspcRoomInfo, ttl: number, now: number): string {
  const phrase = roomExpiry(room, ttl, now);
  const at = room.active ? 0 : expiryTime(room.lastSeen, ttl);
  return at > 0 ? `${phrase} (${formatClock(at)})` : phrase;
}

/** How long the router has been preparing the room, on its own creation clock. */
function preparingValue(room: NdmspcRoomInfo, now: number): string {
  if (room.startedAt <= 0) return "…";
  // `now` is milliseconds; the router's clock is epoch seconds.
  return `${Math.max(0, Math.floor(now / 1000 - room.startedAt))}s`;
}

function DetailAction({
  label,
  icon,
  disabled,
  danger = false,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={label}
            onClick={onClick}
            className={
              danger
                ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                : undefined
            }
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function UrlField({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-[11px] text-foreground">
          {value}
        </code>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                aria-label={`Copy ${label}`}
                onClick={onCopy}
              />
            }
          >
            <Copy className="h-3.5 w-3.5" />
          </TooltipTrigger>
          <TooltipContent>Copy {label}</TooltipContent>
        </Tooltip>
      </div>
      {copied ? <span className="text-[10px] text-emerald-600">copied</span> : null}
    </div>
  );
}
