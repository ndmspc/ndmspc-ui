import { useEffect, useState } from "react";
import { Sun, Moon, Wifi, WifiOff, X } from "lucide-react";
import { UserAccount } from "../user/UserAccount";
import { Button } from "../ui/button";

interface TopHeaderProps {
  wsConnected?: boolean;
  lastHeartbeat?: number | null;
  onConnectWs?: () => void;
  onDisconnectWs?: () => void;
}

export function TopHeader({ wsConnected = false, lastHeartbeat = null, onConnectWs, onDisconnectWs }: TopHeaderProps) {
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const [, setUpdateTrigger] = useState(0);
  const [showWsInfo, setShowWsInfo] = useState(false);

  const wsUrl = import.meta.env.VITE_NDMSPC_WS_URL || "ws://localhost:8080/ws/root.websocket";

  const getHeartbeatTime = () => {
    if (!lastHeartbeat) return "Never";
    const now = Date.now();
    const diff = now - lastHeartbeat;
    if (diff < 1000) return "Just now";
    if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
    return `${Math.floor(diff / 60000)}m ago`;
  };

  const getHeartbeatDetails = () => {
    if (!lastHeartbeat) return "No heartbeat received";
    const date = new Date(lastHeartbeat);
    return date.toLocaleTimeString();
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setUpdateTrigger(prev => prev + 1);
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
              <div className="flex items-center gap-2">
                {wsConnected ? (
                  <>
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <span className="font-semibold text-green-600">Connected</span>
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

            {/* Last Heartbeat */}
            <div>
              <p className="text-muted-foreground mb-1">Last Heartbeat</p>
              <p className="font-semibold text-foreground">{getHeartbeatTime()}</p>
              <p className="font-mono text-[10px] text-muted-foreground mt-1">
                {getHeartbeatDetails()}
              </p>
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
