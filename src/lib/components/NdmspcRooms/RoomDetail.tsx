/**
 * NDMSPC UI — room detail pane.
 *
 * Shows the selected room's fields, its client/WebSocket URLs (copyable) and the
 * cached `room_status` payload — the same information `ndmspc-room-tui` shows.
 */
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";

import type { NdmspcRoomInfo, NdmspcRoomStatus } from "../../rooms/types";
import { roomPageUrl, roomServingUrl, roomServingWsUrl } from "../../rooms/url";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { copyText, formatAge } from "./format";

export interface RoomDetailProps {
  room: NdmspcRoomInfo | null;
  baseUrl: string;
  detail: NdmspcRoomStatus | null;
  now: number;
  busy: boolean;
  onStatus: () => void;
  onDelete: () => void;
  /** Whether to show whose room it is (see `RoomTableProps.showOwner`). */
  showOwner?: boolean;
}

export default function RoomDetail({
  room,
  baseUrl,
  detail,
  now,
  busy,
  onStatus,
  onDelete,
  showOwner = false,
}: RoomDetailProps) {
  const [copied, setCopied] = useState("");
  const [level, setLevel] = useState<"rw" | "ro">("rw");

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
  // token of the level being looked at: one room issues a read-write and a read-only link.
  const access = room.access;
  const token = access ? (level === "ro" ? access.ro : access.rw) : "";
  const pageUrl = roomPageUrl(baseUrl, room.room, token);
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
        <Field name="last seen" value={formatAge(room.lastSeen, now)} />
        {room.error !== "" ? <Field name="error" value={room.error} danger /> : null}
      </div>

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

      {detail !== null ? (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">status</span>
          {Object.entries(detail).map(([key, value]) => (
            <Field key={key} name={key} value={formatValue(value)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Field({ name, value, danger = false }: { name: string; value: string; danger?: boolean }) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="w-24 shrink-0 text-muted-foreground">{name}</span>
      <span
        className={cn("min-w-0 flex-1 break-all", danger ? "text-destructive" : "text-foreground")}
      >
        {value}
      </span>
    </div>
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

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "–";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
