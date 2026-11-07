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
import type { NdmspcClientSample, NdmspcWsClientInfo } from "../../room";
import { Button } from "../ui/button";
import { formatDuration, formatRelativeTime, heartbeatAge } from "./format";
import RoomServerStats from "./RoomServerStats";

export interface RoomInfoPanelProps {
  /** The room's live state and actions. */
  room: NdmspcRoomApi;
  /** Room `/api` URL, for the server version probe. */
  apiUrl: string;
  /**
   * The image this room runs, whole, when whoever entered it knew it (see `NdmspcRoomEntry.image`). The
   * Version row names the **ndmspc-server release** the room itself reports; this image's tag is what
   * that row falls back to when the room has not answered.
   */
  image?: string;
  /** Opens the app's sign-in flow, when one is available (the status row offers it). */
  onSignIn?: () => void;
  onClose: () => void;
}

/** What the room's `/api` bootstrap says about itself. */
interface ServerInfo {
  name: string;
  version: string;
  root: string;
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
  onSignIn,
  onClose,
}: RoomInfoPanelProps) {
  const now = useNow();
  // The `/api` bootstrap belongs to the connection the room answered on: a rolled room runs a fresh
  // server (its start time moves) and a disconnected one has none to describe. The answer is kept with
  // the key it was read for and only used while that key is current, so an old release is never shown
  // as if the room still reported it — derived here rather than cleared from an effect.
  const connectionKey = room.connected ? `${apiUrl}@${room.serverStartedAt ?? ""}` : "";
  const [fetched, setFetched] = useState<{ key: string; info: ServerInfo | null } | null>(null);
  const server = fetched !== null && fetched.key === connectionKey ? fetched.info : null;

  useEffect(() => {
    if (connectionKey === "") return;
    let cancelled = false;
    fetch(apiUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4_000),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (
          data: {
            state?: { server?: { name?: unknown; version?: unknown; root?: unknown } };
          } | null,
        ) => {
          if (cancelled) return;
          const info = data?.state?.server;
          setFetched({
            key: connectionKey,
            info: info
              ? {
                  name: typeof info.name === "string" ? info.name : "",
                  version: typeof info.version === "string" ? info.version : "",
                  root: typeof info.root === "string" ? info.root : "",
                }
              : null,
          });
        },
      )
      .catch(() => {
        if (!cancelled) setFetched({ key: connectionKey, info: null });
      });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, connectionKey]);

  // Any refusal by authentication is one the viewer can only answer by signing in — an expired token
  // included, which is the common case while working. Naming the two codes it started with left the most
  // likely one out, so the panel offered Connect (which reconnects with the same dead token) instead.
  const signInRequired = room.phase === "auth_error";

  // The image this room runs, as whoever entered it knew it (see `NdmspcRoomEntry.image`): the Version
  // row falls back to its tag when the room itself has not answered.
  const runImage = image ?? "";

  // The Version row names the **ndmspc-server release** the room itself reports (its own build, from the
  // `/api` root bootstrap) — what a "Server Info" panel is about — not the image it was rolled onto. The
  // image reference is one hover away, and the Image row below shows it whole. Only when the room has not
  // answered does the row fall back to the image's tag.
  const serverVersion = server !== null && server.version !== "" ? server.version : "";
  const reportedVersion = `${server !== null && server.name !== "" ? `${server.name} ` : ""}v${serverVersion}`;
  const versionLabel =
    serverVersion !== "" ? reportedVersion : runImage === "" ? "" : imageTagOf(runImage);
  // The interpreter only exists once the room answered; the row simply leaves it out otherwise, while
  // Version keeps its image-tag fallback.
  const rootVersion = server !== null ? server.root : "";
  // One line: the server release and the ROOT it runs, each as its own `v<version>`.
  const rootLabel = rootVersion === "" ? "" : `v${rootVersion}`;
  const versionLine = [versionLabel, rootLabel === "" ? "" : `ROOT ${rootLabel}`]
    .filter((part) => part !== "")
    .join("  ·  ");
  const versionTitle =
    serverVersion !== ""
      ? `${runImage === "" ? "" : `${runImage} — `}the room reports ${reportedVersion}${
          rootLabel === "" ? "" : `, ROOT ${rootLabel}`
        }`
      : runImage;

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
            {versionLine !== "" ? (
              // The ndmspc-server release the room reports and the ROOT it runs, one line each as `v...`.
              // The image it was rolled onto is one hover away, and the Image row below shows it whole.
              <span className="truncate" title={versionTitle}>
                {versionLine}
              </span>
            ) : (
              <span className="text-muted-foreground">Server Unknown</span>
            )}
          </p>
        </Section>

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
