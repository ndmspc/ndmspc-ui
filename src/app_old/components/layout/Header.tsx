import { useEffect, useState, useSyncExternalStore } from "react";
import { Sun, Moon, Wifi, WifiOff, X, User, Heart, Activity, LogIn, KeyRound } from "lucide-react";
import { isAnalyticsGranted, loadGtag, clearAnalyticsConsent } from "@/lib/utils/analytics";
import { UserAccount } from "../user/UserAccount";
import { Button } from "../ui/button";
import SystemStatsCompact from "./SystemStatsCompact";
import { useConnectionStore } from "../../store/useConnectionStore";
import { wsAuthManager } from "../../lib/wsAuthManager";
import { client as keycloakClient } from "../../hooks/useAuth";

interface TopHeaderProps {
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

export function TopHeader({ lastHeartbeat = null, wsHeartbeat = null, wsClientCount = null, wsClientHistory = [], wsClientList = [], wsSelfId = null, wsServerStartedAt = null, wsUrl = "ws://localhost:8080/ws/root.websocket", onConnectWs, onDisconnectWs }: TopHeaderProps) {
  const wsConnected = useConnectionStore((state) => state.wsConnected);
  const wsAuthRequired = useConnectionStore((state) => state.wsAuthRequired);
  // Live ws auth state for the shown url (authenticated user / token expiry),
  // driven by the wsAuthManager singleton via useSyncExternalStore.
  const wsAuthState = useSyncExternalStore(
    wsAuthManager.subscribe,
    () => wsAuthManager.getState(wsUrl)
  );
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [showWsInfo, setShowWsInfo] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(() => isAnalyticsGranted());

  // Re-render the token info whenever the keycloak token changes (login,
  // refresh, logout, expiry) by hooking into the keycloak lifecycle callbacks.
  const [tokenVersion, setTokenVersion] = useState(0);
  useEffect(() => {
    const bump = () => setTokenVersion((v) => v + 1);
    const prev = {
      onAuthSuccess: keycloakClient.onAuthSuccess,
      onAuthRefreshSuccess: keycloakClient.onAuthRefreshSuccess,
      onAuthLogout: keycloakClient.onAuthLogout,
      onTokenExpired: keycloakClient.onTokenExpired,
      onReady: keycloakClient.onReady,
    };
    keycloakClient.onAuthSuccess = bump;
    keycloakClient.onAuthRefreshSuccess = bump;
    keycloakClient.onAuthLogout = bump;
    keycloakClient.onTokenExpired = bump;
    keycloakClient.onReady = () => bump();
    return () => {
      keycloakClient.onAuthSuccess = prev.onAuthSuccess;
      keycloakClient.onAuthRefreshSuccess = prev.onAuthRefreshSuccess;
      keycloakClient.onAuthLogout = prev.onAuthLogout;
      keycloakClient.onTokenExpired = prev.onTokenExpired;
      keycloakClient.onReady = prev.onReady;
    };
  }, []);

  // Server version reported by the /api/ root bootstrap endpoint
  // (state.server.name / state.server.version). Refetched when the popover
  // opens and when the target server changes.
  const [serverName, setServerName] = useState<string | null>(null);
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!showWsInfo) return;
    let cancelled = false;
    const apiUrl = wsUrl
      .replace("/ws/root.websocket", "/api")
      .replace(/^ws:/, "http:")
      .replace(/^wss:/, "https:");
    fetch(apiUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4_000),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { state?: { server?: { name?: unknown; version?: unknown } } } | null) => {
        if (cancelled) return;
        if (!data?.state?.server) {
          setServerName(null);
          setServerVersion(null);
          return;
        }
        setServerName(typeof data.state.server.name === "string" ? data.state.server.name : null);
        setServerVersion(typeof data.state.server.version === "string" ? data.state.server.version : null);
      })
      .catch(() => {
        if (cancelled) return;
        // version stays unknown (e.g. unreachable / auth-gated server)
        setServerName(null);
        setServerVersion(null);
      });
    return () => {
      cancelled = true;
    };
  }, [showWsInfo, wsUrl]);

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

  useEffect(() => {
    if (analyticsEnabled) {
      loadGtag();
    }
  }, [analyticsEnabled]);

  useEffect(() => {
    const handler = (ev: Event) => {
      try {
        const detail = (ev as CustomEvent)?.detail;
        if (detail && typeof detail.granted === 'boolean') {
          setAnalyticsEnabled(detail.granted);
        } else {
          setAnalyticsEnabled(isAnalyticsGranted());
        }
      } catch (e) {
        setAnalyticsEnabled(isAnalyticsGranted());
      }
    };

    const storageHandler = (e: StorageEvent) => {
      if (e.key === 'analytics_consent') {
        setAnalyticsEnabled(isAnalyticsGranted());
      }
    };

    window.addEventListener('analytics-consent', handler as EventListener);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener('analytics-consent', handler as EventListener);
      window.removeEventListener('storage', storageHandler);
    };
  }, []);

  // Note: clicking the analytics button clears consent and dispatches an open event (inline handler)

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

  // Token info: prefer the live keycloak access-token claims, fall back to the
  // expiry reported by the server in the websocket `authenticated` event.
  const hasKeycloakConfig =
    Boolean(import.meta.env.VITE_KEYCLOAK_URL) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_REALM) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_CLIENT);
  const keycloakTokenParsed = keycloakClient.tokenParsed as (Record<string, unknown> & {
    exp?: number;
    preferred_username?: string;
    name?: string;
    email?: string;
  }) | null;
  // tokenVersion forces this derivation to re-run after keycloak lifecycle
  // events (login / refresh / logout) that change tokenParsed in place.
  void tokenVersion;

  // Expiry as ms epoch: keycloak `exp` is in seconds.
  const tokenExpiryMs =
    (typeof keycloakTokenParsed?.exp === "number" ? keycloakTokenParsed.exp * 1000 : undefined) ??
    (typeof wsAuthState.expiresAt === "number" ? wsAuthState.expiresAt : undefined) ??
    null;
  const tokenExpired = tokenExpiryMs !== null && tokenExpiryMs <= currentTime;
  const tokenExpiresSoon = tokenExpiryMs !== null && !tokenExpired && tokenExpiryMs - currentTime < 5 * 60 * 1000;

  const formatTokenExpiry = () => {
    if (tokenExpiryMs === null) return null;
    return new Date(tokenExpiryMs).toLocaleString();
  };

  const displayName =
    keycloakTokenParsed?.preferred_username ||
    keycloakTokenParsed?.name ||
    keycloakTokenParsed?.email ||
    wsAuthState.username ||
    null;

  // Realm from the keycloak config, shown as <username>@<realm>.
  const realm = import.meta.env.VITE_KEYCLOAK_REALM as string | undefined;
  const userLabel = displayName && realm ? `${displayName}@${realm}` : displayName;

  // const formatPercent = (part?: number, total?: number) => {
  //   if (typeof part !== "number" || typeof total !== "number" || total === 0) return "--";
  //   return `${Math.round((part / total) * 100)}%`;
  // };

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
        onClick={() => {
          if (wsAuthRequired) {
            onConnectWs?.(); // server needs sign-in: start keycloak login
          } else {
            setShowWsInfo(!showWsInfo);
          }
        }}
        className="flex items-center gap-1.5 px-2 py-1 bg-muted/40 border border-border/30 cursor-pointer hover:bg-muted/60 transition-colors relative"
        title={wsAuthRequired ? "Sign in to connect" : "Click for server info"}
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
        ) : wsAuthRequired ? (
          <>
            <LogIn className="h-3 w-3 text-blue-500" />
            <span className="hidden sm:inline text-[8px] md:text-[9px] font-bold uppercase text-blue-500">Sign in</span>
          </>
        ) : (
          <>
            <WifiOff className="h-3 w-3 text-red-500" />
            <span className="hidden sm:inline text-[8px] md:text-[9px] font-bold uppercase text-red-500">Disconnected</span>
          </>
        )}
      </button>

      {/* Server Info Popover */}
      {showWsInfo && (
        <div className="fixed top-14 right-2 md:absolute md:top-10 md:right-0 z-[301] w-[28rem] bg-card border-2 border-border shadow-2xl rounded-lg p-4 animate-in fade-in zoom-in-95 duration-200 max-w-[calc(100vw-1rem)]" style={{ position: 'fixed' }}>
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-bold uppercase text-foreground">Server Info</span>
            <button
              onClick={() => setShowWsInfo(false)}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-3 text-[12px]">
            {/* Version */}
            <div className="pb-3 border-b border-border/30">
              <p className="text-muted-foreground mb-1">Version</p>
              <p className="font-mono text-[11px] text-foreground leading-relaxed">
                {serverVersion ? (
                  <span className="truncate">
                    {serverName ? `${serverName} v${serverVersion}` : `v${serverVersion}`}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Server Unknown</span>
                )}
                {import.meta.env.VITE_APP_VERSION && (
                  <span className="text-muted-foreground/70">
                    {" · "}UI v{import.meta.env.VITE_APP_VERSION}
                  </span>
                )}
              </p>
            </div>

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
                ) : wsAuthRequired ? (
                  <>
                    <div className="w-2 h-2 rounded-full bg-blue-500" />
                    <span className="font-semibold text-blue-600">Sign-in required</span>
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

            {/* Authentication / Token */}
            <div className="pb-3 border-b border-border/30">
              <div className="flex items-center justify-between mb-1">
                <p className="text-muted-foreground">Authentication</p>
                <KeyRound className="h-3 w-3 text-muted-foreground/50" />
              </div>

              {!hasKeycloakConfig ? (
                <p className="text-[11px] text-muted-foreground">
                  Keycloak is not configured.
                </p>
              ) : tokenExpiryMs !== null ? (
                // A keycloak token is active: show it regardless of whether the
                // websocket to this server is connected yet.
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-muted-foreground">User</span>
                    <span className="font-semibold text-foreground font-mono truncate">
                      {userLabel ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-muted-foreground">Token</span>
                    <span className="font-mono text-foreground flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          tokenExpired
                            ? "text-red-600"
                            : tokenExpiresSoon
                              ? "text-amber-600"
                              : "text-green-600"
                        }`}
                      >
                        {tokenExpired ? "Expired" : `expires in ${formatDuration(tokenExpiryMs - currentTime)}`}
                      </span>
                      <span className="text-foreground/70">
                        · {formatTokenExpiry()}
                      </span>
                    </span>
                  </div>
                </div>
              ) : wsAuthState.authEnabled === false ? (
                <p className="text-[11px] text-muted-foreground">
                  Server runs without authentication (anonymous).
                </p>
              ) : wsAuthRequired ? (
                <p className="text-[11px] text-blue-600">
                  Sign-in required to obtain a token.
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  No active token.
                </p>
              )}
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
              <SystemStatsCompact wsHeartbeat={wsHeartbeat} />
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
                ) : wsAuthRequired ? (
                  <button
                    onClick={() => {
                      onConnectWs?.(); // triggers the keycloak login flow
                      setShowWsInfo(false);
                    }}
                    className="flex-1 px-3 py-2 rounded-md bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border border-blue-500/30 text-[11px] font-bold uppercase transition-colors"
                  >
                    Sign in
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

      {/* Analytics toggle (gentle indicator) */}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 transition-all duration-150 active:scale-90"
        id="analytics-toggle-btn"
        onClick={() => {
          // clear stored consent and request the dialog to open anchored to this button
          try {
            const el = document.getElementById('analytics-toggle-btn');
            clearAnalyticsConsent();
            if (el) {
              const rect = el.getBoundingClientRect();
              try {
                window.dispatchEvent(new CustomEvent('analytics-open', { detail: { rect } }));
              } catch (e) {
                // ignore
              }
            } else {
              try {
                window.dispatchEvent(new CustomEvent('analytics-open'));
              } catch (e) {}
            }
          } catch (e) {
            // ignore
          }
        }}
        title="Manage analytics preferences"
      >
        <Activity className={`h-4 w-4 ${analyticsEnabled ? 'text-green-500' : 'text-muted-foreground'}`} />
      </Button>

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
