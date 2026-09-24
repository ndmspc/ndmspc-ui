/**
 * NDMSPC UI — room detail pane.
 *
 * Shows the selected room's fields, its client/WebSocket URLs (copyable) and the
 * cached `room_status` payload — the same information `ndmspc-room-tui` shows.
 */
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import type { NdmspcRoomEntry, NdmspcRoomInfo } from "../../rooms/types";
import { roomPageUrl, roomServingUrl, roomServingWsUrl } from "../../rooms/url";
import { cn } from "../../utils";
import JsonTree from "../NdmspcRoom/JsonTree";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import {
  copyText,
  expiryTime,
  formatAge,
  formatClock,
  formatExpiry,
  resourceRange,
} from "./format";

export interface RoomDetailProps {
  room: NdmspcRoomInfo | null;
  baseUrl: string;
  now: number;
  busy: boolean;
  onStatus: () => void;
  onDelete: () => void;
  /**
   * Enters the room: called with the room's `/api` URL (carrying `?room=<id>`
   * and, for a room that enforces access, the token of the selected level) and
   * the room it is for. When omitted, the detail pane offers no enter action.
   */
  onEnter?: (apiUrl: string, room: NdmspcRoomEntry) => void;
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
  onStatus,
  onDelete,
  onEnter,
  showOwner = false,
  ttl = 0,
  session = null,
}: RoomDetailProps) {
  const [copied, setCopied] = useState("");
  const [level, setLevel] = useState<"rw" | "ro">("rw");
  /** The state section is open by default: it is what the pane is for, and it can be folded away. */
  const [showState, setShowState] = useState(true);

  if (room === null) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">
        Select a room to see its details.
      </div>
    );
  }

  const state = room.state !== "" ? room.state : room.ready ? "ready" : "not ready";
  const pods = room.preparing ? "–" : `${room.replicas}${room.active ? " (active)" : " (idle)"}`;
  // A room the router gave tokens to refuses traffic without one, so the links handed out carry the
  // token of the level being looked at: one room issues a read-write and a read-only link. The page
  // URL also carries that level (`?access=`), so whoever follows the link opens the room at it and
  // the app knows a read-only link without having to probe the token.
  const access = room.access;
  const token = access ? (level === "ro" ? access.ro : access.rw) : "";
  const pageUrl = roomPageUrl(baseUrl, room.room, token, access ? level : undefined);
  const apiUrl = roomServingUrl(baseUrl, room.room, token);
  const wsUrl = roomServingWsUrl(baseUrl, room.room, token);

  const copy = (key: string, value: string) => {
    void copyText(value).then((ok) => {
      if (ok) setCopied(key);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-sm font-semibold text-foreground">{room.room}</h2>
        <div className="flex shrink-0 items-center gap-1">
          {/* Enters the room in this app (the caller loads the single-room view pointed at
              this `/api` URL) - the URL carries `?room=<id>` and the token of the level
              selected below (read-write by default). A room the router is still creating
              has nothing to enter yet, so the button waits with it: the phase below says
              which step it is on. */}
          {onEnter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={room.preparing}
              onClick={() =>
                onEnter(apiUrl, {
                  id: room.room,
                  name: room.name,
                  level: access ? level : null,
                  access,
                })
              }
              title={room.preparing ? "The room is still being created" : "Enter the room"}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Enter
            </Button>
          ) : null}
          <DetailAction
            label="Refresh status"
            disabled={busy}
            onClick={onStatus}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          />
          <DetailAction
            label="Delete room"
            disabled={busy}
            onClick={onDelete}
            icon={<Trash2 className="h-3.5 w-3.5" />}
            danger
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Field name="resource" value={room.name} />
        {showOwner ? <Field name="owner" value={room.owner ? room.owner : "–"} /> : null}
        <Field name="revision" value={room.revision || "–"} />
        <Field name="state" value={state} />
        {room.preparing ? <Field name="phase" value={room.phase || "service"} /> : null}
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
        <Field name="last seen" value={formatAge(room.lastSeen, now)} />
        {/* What "last seen" is for: the router sweeps a room whose lastSeen is older than the TTL.
            The countdown answers "do I need to do anything", the clock time "when is that" — and it
            is the browser's clock, which is the one the user has in front of them. */}
        <Field name="expires" value={expiryValue(room.lastSeen, ttl, now)} />
        {room.error !== "" ? <Field name="error" value={room.error} danger /> : null}
      </div>

      {/* Why it died last, when it did: the kernel kills a room that outgrows its limit, so this is
          where the reason it stopped serving shows up. */}
      {room.lastError !== undefined ? (
        <div className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-[11px]">
          <p className="font-medium text-destructive">
            {room.lastError.reason} · exit {room.lastError.exitCode}
            {room.lastError.at > 0 ? ` · ${formatAge(room.lastError.at, now)}` : ""}
            {room.lastError.restarts > 0 ? ` · restarted ${room.lastError.restarts}×` : ""}
          </p>
          <p className="mt-0.5 text-destructive">{room.lastError.message}</p>
          {room.lastError.reason === "OOMKilled" ? (
            <p className="mt-0.5 text-muted-foreground">
              A bigger profile is what gives this room more memory.
            </p>
          ) : null}
        </div>
      ) : null}

      {room.code === "no_capacity" ? (
        <p className="text-[11px] text-muted-foreground">
          Free capacity on the cluster, or lower the room&apos;s requests.
        </p>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        {/* Which link to hand out is a choice made where the link is copied. A room that enforces
            nothing (an older one) reports no tokens, and then there is nothing to choose. */}
        {access ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">link</span>
            <Button
              type="button"
              size="sm"
              variant={level === "rw" ? "default" : "outline"}
              onClick={() => setLevel("rw")}
            >
              read-write
            </Button>
            <Button
              type="button"
              size="sm"
              variant={level === "ro" ? "default" : "outline"}
              onClick={() => setLevel("ro")}
            >
              read-only
            </Button>
          </div>
        ) : null}
        <UrlField
          label={access ? `page URL (${level})` : "page URL"}
          value={pageUrl}
          copied={copied === "page"}
          onCopy={() => copy("page", pageUrl)}
        />
        <UrlField
          label={access ? `api URL (${level})` : "api URL"}
          value={apiUrl}
          copied={copied === "api"}
          onCopy={() => copy("api", apiUrl)}
        />
        <UrlField
          label={access ? `websocket URL (${level})` : "websocket URL"}
          value={wsUrl}
          copied={copied === "ws"}
          onCopy={() => copy("ws", wsUrl)}
        />
      </div>

      {/* What a backup would store for this room - its session: the file, the navigator, the
          drill-down - read from the room's own endpoint and shown as a tree, since it nests. Open by
          default, since it is the point of the section; collapsible, since it can be long. */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setShowState((wasOpen) => !wasOpen)}
          aria-expanded={showState}
          title="what a backup stores for this room, read from the room's own /api"

          className="flex items-center gap-1 self-start text-[11px] uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
        >
          {showState ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          session
        </button>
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
  info,
}: {
  name: string;
  value: string;
  danger?: boolean;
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
        className={cn("min-w-0 flex-1 break-all", danger ? "text-destructive" : "text-foreground")}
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

/** `in 30m (16:40:00)`: the countdown, and the local time it lands on when there is one to name. */
function expiryValue(lastSeen: number, ttl: number, now: number): string {
  const phrase = formatExpiry(lastSeen, ttl, now);
  const at = expiryTime(lastSeen, ttl);
  return at > 0 ? `${phrase} (${formatClock(at)})` : phrase;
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
