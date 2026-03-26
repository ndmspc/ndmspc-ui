import { useEffect, useState } from "react";
import { Sun, Moon, Wifi, WifiOff, X, User, Heart } from "lucide-react";
import { UserAccount } from "../user/UserAccount";
import { Button } from "../ui/button";

interface TopHeaderProps {
  wsConnected?: boolean;
  lastHeartbeat?: number | null;
  // heartbeat payload from server - shape may vary, keep flexible
  wsHeartbeat?: any | null;
  wsClientCount?: number | null;
  wsClientHistory?: Array<{ timestamp: number; count: number }>;
  wsClientList?: Array<{ wsId: number; username: string; connectedAt?: number }>;
  wsSelfId?: number | null;
  wsServerStartedAt?: number | null;
  wsUrl?: string;
  onConnectWs?: () => void;
  onDisconnectWs?: () => void;
}

export function TopHeader({ wsConnected = false, lastHeartbeat = null, wsHeartbeat = null, wsClientCount = null, wsClientHistory = [], wsClientList = [], wsSelfId = null, wsServerStartedAt = null, wsUrl = "ws://localhost:8080/ws/root.websocket", onConnectWs, onDisconnectWs }: TopHeaderProps) {
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [showWsInfo, setShowWsInfo] = useState(false);

  const getHeartbeatTime = () => {
    if (!lastHeartbeat) return "Never";
    const diff = currentTime - lastHeartbeat;
    if (diff < 1000) return "Just now";
    if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
    return `${Math.floor(diff / 60000)}m ago`;
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [isDark]);

  const formatRelativeTime = (durationMs: number) => {
    const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
    if (totalSeconds < 60) return `${totalSeconds}s ago`;
    const minutes = Math.floor(totalSeconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  };

  const renderClientSparkline = () => {
    const history = wsClientHistory.length > 60 ? wsClientHistory.slice(-60) : wsClientHistory;
    if (history.length < 2) {
      return <p className="text-[10px] text-muted-foreground">No trend data</p>;
    }

    const width = 140;
    const height = 32;
    const padding = 2;
    const counts = history.map((item) => item.count);
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    const paddedMin = Math.max(0, min - 1);
    const paddedMax = max + 1;
    const range = Math.max(1, paddedMax - paddedMin);
    const step = (width - padding * 2) / (history.length - 1);
    const points = history
      .map((item, index) => {
        const x = padding + index * step;
        const y = height - padding - ((item.count - paddedMin) / range) * (height - padding * 2);
        return `${x},${y}`;
      })
      .join(" ");
    const firstPointAt = history[0]?.timestamp;
    const lastPointAt = history[history.length - 1]?.timestamp;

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
            points={points}
          />
        </svg>
        <div className="text-[10px] text-muted-foreground leading-none">
          <div>
            <span className="uppercase">Max</span>
            <span className="ml-1 font-semibold text-foreground">{max}</span>
          </div>
          <div className="mt-1">
            <span className="uppercase">First</span>
            <span className="ml-1 font-semibold text-foreground">
              {firstPointAt ? formatRelativeTime(currentTime - firstPointAt) : "--"}
            </span>
          </div>
          <div className="mt-1">
            <span className="uppercase">Last</span>
            <span className="ml-1 font-semibold text-foreground">
              {lastPointAt ? new Date(lastPointAt).toLocaleTimeString() : "--"}
            </span>
          </div>
        </div>
      </div>
    );
  };
  const formatDuration = (durationMs: number) => {
    const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  };

  const formatBytes = (bytes?: number) => {
    if (typeof bytes !== "number") return "--";
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  const formatKb = (kb?: number) => {
    if (typeof kb !== "number") return "--";
    if (kb < 1024) return `${kb} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  // const formatPercent = (part?: number, total?: number) => {
  //   if (typeof part !== "number" || typeof total !== "number" || total === 0) return "--";
  //   return `${Math.round((part / total) * 100)}%`;
  // };

  const renderHeartbeatStats = () => {
    if (!wsHeartbeat) {
      return <p className="text-[10px] text-muted-foreground">No system stats</p>;
    }

    const sys = wsHeartbeat.system;
    const file = wsHeartbeat.file;
    const net = wsHeartbeat.net;

    const cpuTotal = typeof sys?.cpu_total === 'number' ? `${sys.cpu_total.toFixed(1)}%` : '--';
    const cpuUser = typeof sys?.cpu_user === 'number' ? `${sys.cpu_user.toFixed(1)}%` : '--';
    const cpuSys = typeof sys?.cpu_sys === 'number' ? `${sys.cpu_sys.toFixed(1)}%` : '--';
    const memRss = formatKb(sys?.mem_rss_kb);
    const memVsize = formatKb(sys?.mem_vsize_kb);

    const fileTotalRead = file?.counters?.totalRead;
    const fileTotalWritten = file?.counters?.totalWritten;
    const fileSpeedRead = file?.speed?.total_read_bps;
    const fileSpeedWrite = file?.speed?.total_write_bps;

    const netTotalRx = net?.counters?.total_rx;
    const netTotalTx = net?.counters?.total_tx;
    const netRxBps = net?.speed?.total_rx_bps;
    const netTxBps = net?.speed?.total_tx_bps;

    const fileList = file?.counters?.files ?? [];
    const netIfaces = net?.speed?.interfaces ?? net?.counters?.interfaces ?? [];

    return (
      <div className="space-y-2 text-[12px]">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-muted-foreground">CPU</p>
            <div className="font-semibold text-foreground">Total {cpuTotal} · User {cpuUser} · Sys {cpuSys}</div>
          </div>
          <div>
            <p className="text-muted-foreground">Memory</p>
            <div className="font-semibold text-foreground">RSS {memRss} · VSize {memVsize}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-muted-foreground">Files</p>
            <div className="font-semibold text-foreground">Read {formatBytes(fileTotalRead)} · Written {formatBytes(fileTotalWritten)}</div>
            <div className="text-[11px] text-muted-foreground">Speed: R {fileSpeedRead ? `${Math.round(fileSpeedRead)} B/s` : '--'} · W {fileSpeedWrite ? `${Math.round(fileSpeedWrite)} B/s` : '--'}</div>
            {fileList.length > 0 && (
              <div className="mt-1 max-h-20 overflow-y-auto text-[11px] text-muted-foreground">
                {fileList.slice(0, 4).map((f: any, idx: number) => (
                  <div key={`${f.name}-${idx}-${f.bytesRead ?? 0}-${f.bytesWritten ?? 0}`} className="flex justify-between">
                    <span className="truncate">{f.name}</span>
                    <span>{formatBytes(f.bytesRead)} / {formatBytes(f.bytesWritten)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-muted-foreground">Network</p>
            <div className="font-semibold text-foreground">RX {formatBytes(netTotalRx)} · TX {formatBytes(netTotalTx)}</div>
            <div className="text-[11px] text-muted-foreground">Speed: RX {netRxBps ? `${Math.round(netRxBps)} B/s` : '--'} · TX {netTxBps ? `${Math.round(netTxBps)} B/s` : '--'}</div>
            {netIfaces.length > 0 && (
              <div className="mt-1 max-h-20 overflow-y-auto text-[11px] text-muted-foreground">
                {netIfaces.slice(0, 6).map((i: any, idx: number) => (
                  <div key={`${i.name}-${idx}`} className="flex justify-between">
                    <span className="truncate">{i.name}</span>
                    <span>{i.rx_bps || i.rx ? `${Math.round(i.rx_bps ?? i.rx)} B/s` : '0'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderClientList = () => {
    if (!wsClientList.length) {
      return <p className="text-[10px] text-muted-foreground">No clients listed</p>;
    }

    const sorted = [...wsClientList].sort((a, b) => a.username.localeCompare(b.username));
    return (
      <div className="max-h-32 overflow-y-auto pr-1 space-y-1">
        {sorted.map((client) => {
          const isSelf = typeof wsSelfId === "number" && client.wsId === wsSelfId;
          const durationLabel = typeof client.connectedAt === "number"
            ? formatDuration(currentTime - client.connectedAt)
            : "--";
          return (
            <div key={client.wsId} className={`flex items-center justify-between rounded px-2 py-1 text-[11px] ${isSelf ? "bg-primary/10" : "bg-muted/30"}`}>
              <span className="font-medium text-foreground truncate">
                {client.username}
                {isSelf && (
                  <span className="ml-1 inline-flex items-center text-primary" aria-label="You">
                    <User className="h-3 w-3" />
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[9px] text-muted-foreground">{durationLabel}</span>
                <span className="text-[9px] text-muted-foreground">#{client.wsId}</span>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex items-center gap-2 md:gap-4 relative z-[300]">
      {/* WebSocket Status - Compact */}
      <button
        onClick={() => setShowWsInfo(!showWsInfo)}
        className="flex items-center gap-1.5 px-2 py-1 bg-muted/40 border border-border/30 cursor-pointer hover:bg-muted/60 transition-colors relative"
        title="Click for WebSocket info"
      >
        {wsConnected ? (
          <>
            <Wifi className="h-3 w-3 text-green-500" />
            <span className="hidden sm:inline text-[8px] md:text-[9px] font-bold uppercase text-foreground/70">Connected</span>
            {typeof wsClientCount === "number" && (
              <span className="ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-green-500/15 text-green-600 text-[8px] font-bold">
                {wsClientCount}
              </span>
            )}
          </>
        ) : (
          <>
            <WifiOff className="h-3 w-3 text-red-500" />
            <span className="hidden sm:inline text-[8px] md:text-[9px] font-bold uppercase text-red-500">Disconnected</span>
          </>
        )}
      </button>

      {/* WebSocket Info Popover */}
      {showWsInfo && (
        <div className="fixed top-14 right-2 md:absolute md:top-10 md:right-0 z-[301] w-[28rem] bg-card border-2 border-border shadow-2xl rounded-lg p-4 animate-in fade-in zoom-in-95 duration-200 max-w-[calc(100vw-1rem)]" style={{ position: 'fixed' }}>
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-bold uppercase text-foreground">WebSocket Info</span>
            <button
              onClick={() => setShowWsInfo(false)}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-3 text-[12px]">
            {/* Status */}
            <div className="pb-3 border-b border-border/30">
              <p className="text-muted-foreground mb-1">Status</p>
              <div className="flex items-center justify-between gap-3">
                {wsConnected ? (
                  <>
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="font-semibold text-green-600">Connected</span>
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {wsServerStartedAt
                          ? `Server since ${new Date(wsServerStartedAt).toLocaleTimeString()} (${formatRelativeTime(currentTime - wsServerStartedAt)})`
                          : "Server since --"}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                      <Heart className="h-3 w-3 text-rose-500" />
                      {getHeartbeatTime()}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    <span className="font-semibold text-red-600">Disconnected</span>
                  </>
                )}
              </div>
            </div>

            {/* URL */}
            <div className="pb-3 border-b border-border/30">
              <p className="text-muted-foreground mb-1">URL</p>
              <p className="font-mono text-[11px] text-foreground break-all bg-muted/30 p-2 rounded">
                {wsUrl}
              </p>
            </div>


            {/* Connected Users */}
            <div>
              <p className="text-muted-foreground mb-1">Connected Users</p>
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold text-foreground">
                  {typeof wsClientCount === "number" ? wsClientCount : "Unknown"}
                </p>
                <div className="text-foreground/80">
                  {renderClientSparkline()}
                </div>
              </div>
            </div>

            {/* Clients List */}
            <div>
              <p className="text-muted-foreground mb-1">Users info</p>
              {renderClientList()}
            </div>

            {/* Heartbeat / System Stats */}
            <div className="pt-3 border-t border-border/30">
              <p className="text-muted-foreground mb-1">System Stats</p>
              {renderHeartbeatStats()}
            </div>

            {/* Connection Actions */}
            <div className="pt-3 border-t border-border/30">
              <div className="flex gap-2">
                {wsConnected ? (
                  <button
                    onClick={() => {
                      onDisconnectWs?.();
                      setShowWsInfo(false);
                    }}
                    className="flex-1 px-3 py-2 rounded-md bg-red-500/10 text-red-600 hover:bg-red-500/20 border border-red-500/30 text-[11px] font-bold uppercase transition-colors"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      onConnectWs?.();
                      setShowWsInfo(false);
                    }}
                    className="flex-1 px-3 py-2 rounded-md bg-green-500/10 text-green-600 hover:bg-green-500/20 border border-green-500/30 text-[11px] font-bold uppercase transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Overlay to close popover */}
      {showWsInfo && (
        <div
          className="fixed inset-0 z-20"
          onClick={() => setShowWsInfo(false)}
        />
      )}

      {/* QUICK TOGGLE BUTTON */}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 transition-all duration-300 active:scale-90"
        onClick={() => setIsDark(!isDark)}
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      >
        {isDark ? (
          <Sun className="h-4 w-4 text-yellow-400 fill-yellow-400/20" />
        ) : (
          <Moon className="h-4 w-4 text-slate-700 fill-slate-700/10" />
        )}
      </Button>
      {/* SEPARATE USER COMPONENT */}
      <UserAccount />
    </div>
  );
}
