/**
 * NDMSPC UI — single-room info panel.
 *
 * The server/websocket information the legacy app showed: version, status,
 * connected users (with a trend), the client list and the server's resource
 * usage. Ported from `app_old/components/layout/Header.tsx`.
 */
import { Heart, Loader2, User, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import type { NdmspcRoomApi } from "../../react/useNdmspcRoom";
import { roomIdOf, roomRouterBaseOf } from "../../room";
import type { NdmspcClientSample, NdmspcWsClientInfo } from "../../room";
import { NdmspcRoomClient } from "../../rooms/NdmspcRoomClient";
import type { NdmspcRoomInfo } from "../../rooms/types";
import { Button } from "../ui/button";
import { formatDuration, formatRelativeTime, heartbeatAge } from "./format";
import { resourcesLabel } from "../NdmspcRooms/format";
import RoomServerStats from "./RoomServerStats";

export interface RoomInfoPanelProps {
  /** The room's live state and actions. */
  room: NdmspcRoomApi;
  /**
   * Supplies the `Authorization` header, so the panel can ask the **router** about this room. The room
   * itself cannot answer what the rooms view shows - what it runs, its size, who owns it - since its own
   * bootstrap carries only its build; the router holds the rest.
   */
  getAuthHeaders?: () => Record<string, string>;
  /** Room `/api` URL, for the server version probe. */
  apiUrl: string;
  /**
   * The image this room runs, whole, when whoever entered it knew it (see `NdmspcRoomEntry.image`): the
   * Version row names its tag and shows the reference on hover. Without it the row falls back to what the
   * room says about itself, which is its ndmspc build rather than the image it was rolled onto.
   */
  image?: string;
  /** Opens the app's sign-in flow, when one is available (the status row offers it). */
  onSignIn?: () => void;
  onClose: () => void;
}

/** The tag half of an image reference: everything after the last `:` (`repo/base:v1.4.0` -> `v1.4.0`).
 *  A reference that names no tag reads as itself, so nothing is hidden by the shorter label. */
function imageTagOf(image: string): string {
  const colon = image.lastIndexOf(":");
  return colon === -1 ? image : image.slice(colon + 1);
}

export default function RoomInfoPanel({
  room,
  apiUrl,
  image,
  getAuthHeaders,
  onSignIn,
  onClose,
}: RoomInfoPanelProps) {
  const now = useNow();
  const [server, setServer] = useState<{ name: string; version: string } | null>(null);

  // Server name/version from the `/api` root bootstrap, while the panel is open.
  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4_000),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { state?: { server?: { name?: unknown; version?: unknown } } } | null) => {
        if (cancelled) return;
        const info = data?.state?.server;
        setServer(
          info
            ? {
                name: typeof info.name === "string" ? info.name : "",
                version: typeof info.version === "string" ? info.version : "",
              }
            : null,
        );
      })
      .catch(() => {
        if (!cancelled) setServer(null);
      });
    return () => {
      cancelled = true;
    };
  }, [apiUrl]);

  // Any refusal by authentication is one the viewer can only answer by signing in — an expired token
  // included, which is the common case while working. Naming the two codes it started with left the most
  // likely one out, so the panel offered Connect (which reconnects with the same dead token) instead.
  const signInRequired = room.phase === "auth_error";

  // What the **router** knows about this room, read here because the room itself cannot say it: what it
  // runs, its size, who owns it. Same record the rooms view shows, so the two read alike.
  const roomId = roomIdOf(apiUrl);
  const routerBase = roomRouterBaseOf(apiUrl);
  const [facts, setFacts] = useState<NdmspcRoomInfo | null>(null);
  useEffect(() => {
    if (roomId === "" || routerBase === "") return;
    let cancelled = false;
    const client = new NdmspcRoomClient({
      baseUrl: routerBase,
      ...(getAuthHeaders === undefined ? {} : { getAuthHeaders }),
    });
    void client
      .list()
      .then((answer) => {
        if (cancelled) return;
        setFacts(answer.rooms.find((one) => one.room === roomId) ?? null);
      })
      .catch(() => {
        // A router that cannot be read leaves the panel as it was: this is added detail, not the panel's
        // reason to be.
        if (!cancelled) setFacts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, routerBase, getAuthHeaders]);

  // The image this room runs: the router's own report when the panel could read it, else what the entry
  // carried when the room was entered, and only failing both the room's build. The tag is what fits on the
  // row; the whole reference is what a hover shows, with the room's build beside it.
  const runImage = facts?.image ?? image ?? "";
  const versionLabel = runImage === "" ? "" : imageTagOf(runImage);
  const versionTitle =
    runImage === ""
      ? ""
      : server === null
        ? runImage
        : `${runImage} — the room reports ${server.name ? `${server.name} ` : ""}v${server.version}`;

  return (
    <div className="absolute right-3 top-12 z-40 max-h-[calc(100%-4rem)] w-[28rem] max-w-[calc(100vw-1.5rem)] overflow-auto rounded-lg border-2 border-border bg-card p-4 shadow-2xl">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm font-bold uppercase text-foreground">Server Info</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <X size={16} />
        </button>
      </div>

      <div className="space-y-3 text-[12px]">
        <Section label="Version">
          <p className="font-mono text-[11px] leading-relaxed text-foreground">
            {versionLabel !== "" ? (
              // What the room was rolled onto, which is the thing a viewer comparing rooms asks about; the
              // whole reference is one hover away, since it is the tag alone that fits here. The room's own
              // answer (its build) follows in the tooltip and stands in when nobody said which image.
              <span className="truncate" title={versionTitle}>
                {versionLabel}
              </span>
            ) : server === null ? (
              <span className="text-muted-foreground">Server Unknown</span>
            ) : (
              <span className="truncate">
                {server.name ? `${server.name} v${server.version}` : `v${server.version}`}
              </span>
            )}
          </p>
        </Section>

        {/* The room as the router keeps it — the same record the rooms view's detail pane shows, minus the
            session (this *is* the session; what is wanted here is what the room is, not what is in it). A
            router that could not be read leaves these out rather than showing blanks. */}
        {facts === null ? null : (
          <>
            {facts.profile === undefined || facts.profile === "" ? null : (
              <Section label="Size">
                <p className="text-[11px] text-foreground">
                  {facts.profile}
                  {facts.resources === undefined ? "" : ` — ${resourcesLabel(facts.resources)}`}
                </p>
              </Section>
            )}
            {facts.owner === undefined || facts.owner === "" ? null : (
              <Section label="Owner">
                <p className="text-[11px] text-foreground">{facts.owner}</p>
              </Section>
            )}
            <Section label="Image">
              <p className="font-mono text-[11px] leading-relaxed text-foreground" title={runImage}>
                <span className="truncate">{runImage === "" ? "unknown" : runImage}</span>
              </p>
            </Section>
          </>
        )}

        <Section label="Status">
          <div className="flex items-center justify-between gap-3">
            {room.connected ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  <span className="font-semibold text-emerald-600">Connected</span>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {room.serverStartedAt !== null
                      ? `Server since ${new Date(room.serverStartedAt).toLocaleTimeString()} (${formatRelativeTime(now - room.serverStartedAt)})`
                      : "Server since --"}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                  <Heart className="h-3 w-3 text-rose-500" />
                  {heartbeatAge(room.lastHeartbeat, now)}
                </span>
              </>
            ) : signInRequired ? (
              <>
                <div className="h-2 w-2 rounded-full bg-blue-500" />
                <span className="font-semibold text-blue-600">Sign-in required</span>
              </>
            ) : room.phase === "connecting" || room.phase === "authenticating" ? (
              <>
                <div className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                <span className="font-semibold text-amber-600">{room.phase}…</span>
              </>
            ) : (
              <>
                <div className="h-2 w-2 rounded-full bg-red-500" />
                <span className="font-semibold text-red-600">Disconnected</span>
              </>
            )}
          </div>
        </Section>

        <Section label="Connected Users">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold text-foreground">
              {room.clients === null ? "Unknown" : room.clients}
            </p>
            <ClientSparkline history={room.clientHistory} now={now} />
          </div>
        </Section>

        <Section label="Users info" bordered={false}>
          <ClientList clients={room.clientList} selfId={room.selfId} now={now} />
        </Section>

        <div className="border-t border-border/30 pt-3">
          <p className="mb-1 text-muted-foreground">System Stats</p>
          <RoomServerStats heartbeat={room.heartbeat} stats={room.stats} />
        </div>

        <div className="border-t border-border/30 pt-3">
          <div className="flex gap-2">
            {room.connected ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20"
                onClick={() => {
                  room.disconnect();
                  onClose();
                }}
              >
                Disconnect
              </Button>
            ) : signInRequired && onSignIn ? (
              <Button
                type="button"
                size="sm"
                className="flex-1"
                onClick={() => {
                  onSignIn();
                  onClose();
                }}
              >
                Sign in
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => {
                  room.connect();
                  onClose();
                }}
              >
                {room.phase === "connecting" || room.phase === "authenticating" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Connect
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({
  label,
  children,
  bordered = true,
}: {
  label: string;
  children: ReactNode;
  bordered?: boolean;
}) {
  return (
    <div className={bordered ? "border-b border-border/30 pb-3" : ""}>
      <p className="mb-1 text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

/** The connected-user trend line. */
function ClientSparkline({ history, now }: { history: NdmspcClientSample[]; now: number }) {
  const points = history.length > 60 ? history.slice(-60) : history;
  if (points.length < 2) {
    return <p className="text-[10px] text-muted-foreground">No trend data</p>;
  }

  const width = 140;
  const height = 32;
  const padding = 2;
  const counts = points.map((sample) => sample.count);
  const max = Math.max(...counts);
  const paddedMin = Math.max(0, Math.min(...counts) - 1);
  const range = Math.max(1, max + 1 - paddedMin);
  const step = (width - padding * 2) / (points.length - 1);
  const polyline = points
    .map((sample, index) => {
      const x = padding + index * step;
      const y = height - padding - ((sample.count - paddedMin) / range) * (height - padding * 2);
      return `${x},${y}`;
    })
    .join(" ");
  const first = points[0]?.timestamp;
  const last = points[points.length - 1]?.timestamp;

  return (
    <div className="flex items-start gap-2">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block"
        aria-label="Connected users trend"
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-primary"
          points={polyline}
        />
      </svg>
      <div className="text-[10px] leading-none text-muted-foreground">
        <div>
          <span className="uppercase">Max</span>
          <span className="ml-1 font-semibold text-foreground">{max}</span>
        </div>
        <div className="mt-1">
          <span className="uppercase">First</span>
          <span className="ml-1 font-semibold text-foreground">
            {first !== undefined ? formatRelativeTime(now - first) : "--"}
          </span>
        </div>
        <div className="mt-1">
          <span className="uppercase">Last</span>
          <span className="ml-1 font-semibold text-foreground">
            {last !== undefined ? new Date(last).toLocaleTimeString() : "--"}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The connected clients, the viewer marked. */
function ClientList({
  clients,
  selfId,
  now,
}: {
  clients: NdmspcWsClientInfo[];
  selfId: number | null;
  now: number;
}) {
  if (clients.length === 0) {
    return <p className="text-[10px] text-muted-foreground">No clients listed</p>;
  }
  const sorted = [...clients].sort((a, b) => a.username.localeCompare(b.username));
  return (
    <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
      {sorted.map((client) => {
        const isSelf = selfId !== null && client.wsId === selfId;
        const duration =
          client.connectedAt !== undefined ? formatDuration(now - client.connectedAt) : "--";
        return (
          <div
            key={client.wsId}
            className={`flex items-center justify-between rounded px-2 py-1 text-[11px] ${
              isSelf ? "bg-primary/10" : "bg-muted/30"
            }`}
          >
            <span className="truncate font-medium text-foreground">
              {client.username}
              {isSelf ? (
                <span className="ml-1 inline-flex items-center text-primary" aria-label="You">
                  <User className="h-3 w-3" />
                </span>
              ) : null}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[9px] text-muted-foreground">{duration}</span>
              <span className="text-[9px] text-muted-foreground">#{client.wsId}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Re-renders once a second so ages and token countdowns stay accurate. */
function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
