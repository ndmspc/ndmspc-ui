import React, { useState, useRef, useEffect, useCallback, useSyncExternalStore } from "react";

import { env } from "@/lib/utils/runtimeEnv";
import { useStore, generateDefaults } from "../../store/useStore";
import { useApiStore } from "../../store/useApiStore";
import { useConnectionStore } from "../../store/useConnectionStore";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import { wsAuthManager } from "../../lib/wsAuthManager";
import useAuth from "../../hooks/useAuth";
import { xrStore } from "../visualization/Scene";


// Components
import Mode2D from "@/app_old/components/pages/Mode2D.tsx";
// @ts-ignore
import { histogramSubjectGet, configSubjectGet } from "@ndmspc/ndmvr";

// Data
import { DEFAULT_SCHEMA, LOADER_WORKSPACE } from "../../data/schemas";
// import CanvasManager from "../visualization/CanvasManager";
import { postQuestionnaireResponse } from "@/app_old/api/questionnaires";
import { wsFetch } from "@/app_old/api/wsRequest";


const CLIENT_HISTORY_WINDOW_MS = 5 * 60 * 1000;

/**
 * WebSocket auto-connect intent persisted across the Keycloak login redirect
 * (which reloads the page). Stores the API base url (without trailing slash)
 * the user wanted to connect to before being sent to the login page.
 */
const AUTO_CONNECT_KEY = "ndmspc:ws:auto-connect";

function getAutoConnectApiUrl(): string | null {
  try {
    return sessionStorage.getItem(AUTO_CONNECT_KEY);
  } catch {
    return null;
  }
}

function setAutoConnectApiUrl(apiUrl: string) {
  try {
    sessionStorage.setItem(AUTO_CONNECT_KEY, apiUrl.replace(/\/$/, ""));
  } catch {
    // ignore
  }
}

function clearAutoConnectApiUrl() {
  try {
    sessionStorage.removeItem(AUTO_CONNECT_KEY);
  } catch {
    // ignore
  }
}

function NdmspcNgntAppOld() {
  // Reactive subscription to the active API server from settings (no picker).
  const apiUrl =
    useApiStore((state) =>
      state.servers.find((server) => server.id === state.activeServerId)?.url
    ) ?? "http://localhost:8080/api";
  const wsUrl = apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");

  // Always read the very latest active server (settings may have just changed).
  const getActiveServer = () => {
    const currentServers = useApiStore.getState().servers;
    const currentActiveId = useApiStore.getState().activeServerId;
    return currentServers.find(s => s.id === currentActiveId);
  };

  const heartbeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const HEARTBEAT_TIMEOUT = 30000; // 30 seconds - backup check
  const connectedWsUrlRef = useRef<string | null>(null);
  const successTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectionAttemptTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const CONNECTION_ATTEMPT_TIMEOUT = 10000; // 10 seconds - timeout for connection attempt
  // Forward reference for the heartbeat-buffer cleanup defined further down.
  const clearPendingHeartbeatRef = useRef<() => void>(() => {});

  const xrSession = useSyncExternalStore(xrStore.subscribe, () => xrStore.getState().session);
  const isXRActive = Boolean(xrSession);

  // Mirror the active XR session onto <body> so XR-aware global styles apply.
  useEffect(() => {
    document.body.classList.toggle("xr-active", isXRActive);
    return () => document.body.classList.remove("xr-active");
  }, [isXRActive]);


  // WebSocket Connection
  // Actual WebSocket connection logic
  const performWebSocketConnection = () => {
    // Always use the latest active server (in case it was just changed)
    const currentActiveServer = getActiveServer();
    const currentApiUrl = currentActiveServer?.url || "http://localhost:8080/api";
    const currentWsUrl = currentApiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
    // Always disconnect previous broker before connecting
    try {
      if (connectedWsUrlRef.current && connectedWsUrlRef.current !== currentWsUrl) {
        brokerManagerGet().disconnectWsByUrl(connectedWsUrlRef.current);
        wsAuthManager.release(connectedWsUrlRef.current);
      }
    } catch (e) {
      // Ignore disconnect errors
    }
    setWsConnectFailed(false);
    setWsConnectSuccess(false);
    // Clear any existing attempt timeout
    if (connectionAttemptTimeoutRef.current) {
      clearTimeout(connectionAttemptTimeoutRef.current);
    }
    // Set a fail-safe timeout in case neither ready nor auth_error arrives
    // (the wsAuthManager drives connecting/ready/error states).
    connectionAttemptTimeoutRef.current = setTimeout(() => {
      const state = wsAuthManager.getState(currentWsUrl);
      if (state.phase !== "ready" && state.phase !== "auth_error") {
        setWsConnectFailed(true);
        setWsConnectSuccess(false);
        // Auto-hide failed after 3 seconds
        if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
        successTimeoutRef.current = setTimeout(() => {
          setWsConnectFailed(false);
        }, 3000);
      }
    }, CONNECTION_ATTEMPT_TIMEOUT);
    try {
      brokerManagerGet().getBrokerByUrl(currentWsUrl, true);
      connectedWsUrlRef.current = currentWsUrl;
      wsAuthManager.manage(currentWsUrl);
      // Connection + auth are async - the wsAuthManager and callbacks handle them
    } catch (error) {
      console.error("Failed to connect WebSocket:", error);
      // Clear the timeout since we failed immediately
      if (connectionAttemptTimeoutRef.current) {
        clearTimeout(connectionAttemptTimeoutRef.current);
      }
      setWsConnectFailed(true);
      setWsConnectSuccess(false);
      // Auto-hide failed after 3 seconds
      if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
      successTimeoutRef.current = setTimeout(() => {
        setWsConnectFailed(false);
      }, 3000);
    }
  };

  // WebSocket Connection trigger: always connects to the ACTIVE server from
  // settings (no server picker). When that server requires sign-in, starts the
  // keycloak flow and auto-connects after the login redirect.
  const connectWebSocket = () => {
    const targetWs = connectedWsUrlRef.current || wsUrl;
    const authState = wsAuthManager.getState(targetWs);
    const authRequired =
      (authState.phase === "auth_error" &&
        (authState.error?.code === "authentication_required" ||
          authState.error?.code === "not_logged_in")) ||
      useConnectionStore.getState().wsAuthRequired;
    if (authRequired && hasKeycloakAuth) {
      // Remember the active server so we auto-connect after the login redirect.
      const currentActiveServer = getActiveServer();
      const currentApiUrl = currentActiveServer?.url || "http://localhost:8080/api";
      setAutoConnectApiUrl(currentApiUrl);
      login();
      return;
    }
    performWebSocketConnection();
  };

  const disconnectWebSocket = () => {
    // A manual disconnect cancels any pending sign-in-to-connect intent.
    clearAutoConnectApiUrl();
    try {
      if (connectedWsUrlRef.current) {
        brokerManagerGet().disconnectWsByUrl(connectedWsUrlRef.current);
        wsAuthManager.release(connectedWsUrlRef.current);
        connectedWsUrlRef.current = null;
      } else {
        brokerManagerGet().disconnectWsByUrl(wsUrl);
        wsAuthManager.release(wsUrl);
      }
      setWsConnected(false);
      setLastHeartbeat(null);
      setWsHeartbeat(null);
      // clear any pending buffered heartbeat apply
      clearPendingHeartbeatRef.current();
      setWsClientCount(null);
      setWsClientHistory([]);
      setWsClientList([]);
      setWsSelfId(null);
      setWsServerStartedAt(null);
      if (heartbeatTimeoutRef.current) {
        clearTimeout(heartbeatTimeoutRef.current);
      }
    } catch (error) {
      console.error("Failed to disconnect WebSocket:", error);
    }
  };

  // Reset heartbeat timeout (backup check)
  const resetHeartbeatTimeout = useCallback(() => {
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
    heartbeatTimeoutRef.current = setTimeout(() => {
      const authState = wsAuthManager.getState(wsUrl);
      if (authState.phase === "idle") {
        const status = brokerManagerGet().getBrokerStatus(wsUrl);
        if (!status.connected) {
          setWsConnected(false);
        }
      }
    }, HEARTBEAT_TIMEOUT);
  }, [wsUrl]);

  // Handle connection established (called by the wsAuthManager via the hook,
  // i.e. the socket is open AND the auth handshake completed / not required)
  const handleConnectionEstablished = useCallback(() => {
    // Clear the connection attempt timeout since we succeeded
    if (connectionAttemptTimeoutRef.current) {
      clearTimeout(connectionAttemptTimeoutRef.current);
    }

    // Connected (possibly right after a login redirect): drop the intent.
    clearAutoConnectApiUrl();
    setWsConnected(true);
    setWsConnectSuccess(true);
    setWsConnectFailed(false); // Hide failed if success
    setLastHeartbeat(Date.now());
    resetHeartbeatTimeout();

    // Auto-hide success after 3 seconds
    if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
    successTimeoutRef.current = setTimeout(() => {
      setWsConnectSuccess(false);
    }, 3000);
  }, [resetHeartbeatTimeout]);

  // Handle connection failed
  const handleConnectionFailed = useCallback((error: any) => {
    // Clear the connection attempt timeout since we already failed
    if (connectionAttemptTimeoutRef.current) {
      clearTimeout(connectionAttemptTimeoutRef.current);
    }

    setWsConnected(false);
    setWsConnectFailed(true);
    setWsConnectSuccess(false); // Hide success if failed
    setLastHeartbeat(null);
    setWsHeartbeat(null);
    setWsClientCount(null);
    setWsClientHistory([]);
    setWsClientList([]);
    setWsSelfId(null);
    setWsServerStartedAt(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
    if (import.meta.env.DEV) {
      console.warn("[ws] connection/auth failed:", error);
    }

    // Auto-hide failed after 1.2 seconds (unless it's an auth error that needs
    // the user to act - wsAuthRequired keeps a persistent hint in the header).
    const authRequired = useConnectionStore.getState().wsAuthRequired;
    if (!authRequired) {
      if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
      successTimeoutRef.current = setTimeout(() => {
        setWsConnectFailed(false);
      }, 1200);
    }
  }, []);

  // Handle connection closed
  const handleConnectionClosed = useCallback(() => {
    if (connectionAttemptTimeoutRef.current) {
      clearTimeout(connectionAttemptTimeoutRef.current);
    }
    setWsConnected(false);
    setLastHeartbeat(null);
    setWsHeartbeat(null);
    setWsClientCount(null);
    setWsClientHistory([]);
    setWsClientList([]);
    setWsSelfId(null);
    setWsServerStartedAt(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
    // Clear any pending heartbeat buffer/timer to avoid late updates
    clearPendingHeartbeatRef.current();
  }, []);

  // Cleanup: disconnect when component unmounts (no auto-connect - user must manually connect via button)
  useEffect(() => {
    return () => {
      if (connectedWsUrlRef.current) {
        try {
          brokerManagerGet().disconnectWsByUrl(connectedWsUrlRef.current);
          wsAuthManager.release(connectedWsUrlRef.current);
          if (heartbeatTimeoutRef.current) {
            clearTimeout(heartbeatTimeoutRef.current);
          }
        } catch (error) {
          // Cleanup: brokerManager not available or already disconnected
        }
      }
      if (connectionAttemptTimeoutRef.current) {
        clearTimeout(connectionAttemptTimeoutRef.current);
      }
      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current);
      }
    };
  }, []);

  // When the ACTIVE API server changes in Settings, point the WebSocket at the
  // new server: reconnect if there was already a live connection or attempt.
  const previousWsUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const previousWsUrl = previousWsUrlRef.current;
    previousWsUrlRef.current = wsUrl;

    // First run / wsUrl unchanged: nothing to do (manual connect flow).
    if (!previousWsUrl || previousWsUrl === wsUrl) return;

    // Reconnect only when the user had actually connected (or was connecting).
    const wasEngaged =
      connectedWsUrlRef.current !== null ||
      wsAuthManager.getState(previousWsUrl).phase !== "idle";
    if (!wasEngaged) return;

    // Drop state from the previous server so the info panel does not show old
    // heartbeats/clients against the new URL.
    setWsConnected(false);
    setLastHeartbeat(null);
    setWsHeartbeat(null);
    setWsClientCount(null);
    setWsClientHistory([]);
    setWsClientList([]);
    setWsSelfId(null);
    setWsServerStartedAt(null);
    clearPendingHeartbeatRef.current();

    performWebSocketConnection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsUrl]);

  // Heartbeat handling is performed inline when heartbeat payloads are applied

  const { workspaces, liveConfigs, addWorkspace, deleteWorkspace, updateConfig, updateFormConfig, updateWorkspaceTitle, updateWorkspace, importWorkspace } = useStore();

  // --- STATE MANAGEMENT ---
  const [activeWorkspace, setActiveWorkspace] = useState<any>(workspaces[0] || LOADER_WORKSPACE);
  // Ensure activeWorkspace is always the latest from the store after updates
  useEffect(() => {
    if (!activeWorkspace || !activeWorkspace.id) return;
    const fresh = workspaces.find(ws => ws.id === activeWorkspace.id);
    if (fresh && fresh !== activeWorkspace) {
      setActiveWorkspace(fresh);
    }
  }, [workspaces, activeWorkspace?.id]);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isSpatialMode, setIsSpatialMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showStateRegistry, setShowStateRegistry] = useState(false);

  // Effect: Handle when active workspace is deleted
  useEffect(() => {
    // Check if current active workspace still exists
    const workspaceExists = workspaces.some(ws => ws.id === activeWorkspace?.id) || activeWorkspace?.id === 'loader';

    if (!workspaceExists) {
      // Switch to first available workspace or loader
      const fallbackWorkspace = workspaces[0] || LOADER_WORKSPACE;
      setActiveWorkspace(fallbackWorkspace);
    }
  }, [workspaces, activeWorkspace]);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const wsConnected = useConnectionStore((state) => state.wsConnected);
  const setWsConnected = useConnectionStore((state) => state.setWsConnected);
  const wsConnecting = useConnectionStore((state) => state.wsConnecting);
  const wsAuthRequired = useConnectionStore((state) => state.wsAuthRequired);
  const wsAuthError = useConnectionStore((state) => state.wsAuthError);
  const [isAuthenticated, keycloakToken, , login] = useAuth();
  const hasKeycloakAuth =
    Boolean(env("VITE_KEYCLOAK_URL")) &&
    Boolean(env("VITE_KEYCLOAK_REALM")) &&
    Boolean(env("VITE_KEYCLOAK_CLIENT"));
  const [wsConnectSuccess, setWsConnectSuccess] = useState(false);
  const [wsConnectFailed, setWsConnectFailed] = useState(false);
  const [lastHeartbeat, setLastHeartbeat] = useState<number | null>(null);
  const [wsClientCount, setWsClientCount] = useState<number | null>(null);
  const [wsClientHistory, setWsClientHistory] = useState<Array<{ timestamp: number; count: number }>>([]);
  const [wsClientList, setWsClientList] = useState<Array<{ wsId: number; username: string; connectedAt?: number }>>([]);
  const [wsSelfId, setWsSelfId] = useState<number | null>(null);
  const [wsServerStartedAt, setWsServerStartedAt] = useState<number | null>(null);
  const [wsHeartbeat, setWsHeartbeat] = useState<any | null>(null);


  // Resizable Logic
  // Keep the inspector width stable while accordion content is expanded or
  // collapsed. `fit-content` caused the sidebar to jump with its contents.
  const [inspectorWidth, setInspectorWidth] = useState<number | null>(400);
  const isResizing = useRef(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const runWorkspaceRef = useRef<any>(null);

  // Loader states
  const [url, setUrl] = useState("");
  const [isLoading] = useState(false);
  const [error] = useState<string | null>(null);

  // Progress tracking
  const [showProgress, setShowProgress] = useState(false);

  // Remember previous server heartbeat to restore after Run dialog closes
  const prevHeartbeatRef = useRef<number | null>(null);

  // Hide Registry when dialog is open (do not restore)
  useEffect(() => {
    if (showProgress) setShowStateRegistry(false);
  }, [showProgress]);
  const [progressItems, setProgressItems] = useState<Array<{ key: string; status: 'pending' | 'success' | 'error' | 'warning'; message?: string; inputData?: any }>>(
    []
  );
  const [autoCloseProgress, setAutoCloseProgress] = useState(true);
  const [expandedRequestKeys, setExpandedRequestKeys] = useState<Set<string>>(new Set());
  const [isExecuting, setIsExecuting] = useState(false);
  const [selectedRequestKeys, setSelectedRequestKeys] = useState<Set<string>>(new Set());

  const pushClientCount = useCallback((count: number) => {
    const now = Date.now();
    setWsClientCount(count);
    setWsClientHistory((prev) => {
      const trimmed = prev.filter((item) => now - item.timestamp <= CLIENT_HISTORY_WINDOW_MS);
      return [...trimmed, { timestamp: now, count }];
    });
  }, []);

  // Buffer heartbeat updates to avoid flooding renders during high-frequency heartbeats
  const heartbeatBufferRef = useRef<any | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const latestClientCountRef = useRef<number | null>(null);
  const HEARTBEAT_APPLY_DELAY = 150; // ms
  const MIN_HEARTBEAT_INTERVAL = 200; // ms - drop heartbeats faster than this
  const lastHeartbeatAppliedRef = useRef<number>(0);
  const lastHeartbeatPayloadRef = useRef<string | null>(null);

  const scheduleApplyHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current != null) return;
    heartbeatTimerRef.current = window.setTimeout(() => {
      const payload = heartbeatBufferRef.current;
      const clientCount = latestClientCountRef.current;
      if (payload !== null) {
        try {
          const payloadStr = JSON.stringify(payload);
          if (payloadStr !== lastHeartbeatPayloadRef.current) {
            const appliedAt = Date.now();
            setWsHeartbeat(payload);
            lastHeartbeatPayloadRef.current = payloadStr;
            lastHeartbeatAppliedRef.current = appliedAt;
            setLastHeartbeat(appliedAt);
          }
        } catch (e) {
          const appliedAt = Date.now();
          setWsHeartbeat(payload);
          lastHeartbeatAppliedRef.current = appliedAt;
          setLastHeartbeat(appliedAt);
        }
      }
      if (typeof clientCount === 'number') {
        pushClientCount(clientCount);
      }
      heartbeatBufferRef.current = null;
      latestClientCountRef.current = null;
      if (heartbeatTimerRef.current != null) {
        clearTimeout(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
    }, HEARTBEAT_APPLY_DELAY) as unknown as number;
  }, [pushClientCount]);

  const clearPendingHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current != null) {
      clearTimeout(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    heartbeatBufferRef.current = null;
    latestClientCountRef.current = null;
  }, []);

  // Keep the ref used by the (earlier-defined) connection handlers in sync.
  clearPendingHeartbeatRef.current = clearPendingHeartbeat;

  // Handle WebSocket messages for workspace schema updates
  const handleWebsocketMessage = useCallback((data: any) => {
    const { parsedJson } = parseWebsocketMessage(data);
    if (!parsedJson) return;

    const normalizeUsers = (users: any[]) => users
      .map((item: any) => ({
        wsId: Number(item?.wsId),
        username: String(item?.username ?? ""),
        connectedAt: typeof item?.connectedAt === "number" ? item.connectedAt : undefined,
      }))
      .filter((item: any) => Number.isFinite(item.wsId) && item.username.length > 0);

    // ── Standard events ──────────────────────────────────────────────────────
    if (parsedJson?.event === "heartbeat") {
      // Drop heartbeats that arrive too frequently to avoid UI churn
      const now = Date.now();
      if (now - (lastHeartbeatAppliedRef.current || 0) < MIN_HEARTBEAT_INTERVAL) {
        // Too soon since last applied heartbeat — drop/coalesce silently
        return;
      }

      // Buffer heartbeat payload and apply in batches to avoid frequent rerenders
      const payload = parsedJson?.payload ?? null;
      heartbeatBufferRef.current = payload;
      const nextCount = payload?.clients;
      if (typeof nextCount === "number") latestClientCountRef.current = nextCount;
      scheduleApplyHeartbeat();
      const serverStartedAt = payload?.serverStartedAt;
      if (typeof serverStartedAt === "number") setWsServerStartedAt(serverStartedAt);
      const users = payload?.users;
      if (Array.isArray(users)) setWsClientList(normalizeUsers(users));

    } else if (parsedJson?.event === "welcome") {
      const nextId = parsedJson?.payload?.wsId;
      if (typeof nextId === "number") setWsSelfId(nextId);

    } else if (parsedJson?.event === "clients") {
      const nextCount = parsedJson?.payload?.count;
      if (typeof nextCount === "number") pushClientCount(nextCount);
      const users = parsedJson?.payload?.users;
      if (Array.isArray(users)) setWsClientList(normalizeUsers(users));

    }
    // else if (parsedJson?.event === "ngnt") {

    //   const payload = parsedJson.payload as Record<string, any>;
    //   const pads = configSubjectGet().getValue()?.config?.environment?.histogramPads ?? [];

    //   const payloadEntries = Object.entries(payload);

    //   payloadEntries.forEach(([commandKey, value]: [string, any]) => {
    //     const pad = pads.find((p: any) => p.id === commandKey) ?? pads[0];
    //     if (!pad) return;

    //     // ── KEY FIX: unwrap TList → single histogram object ──────────────────
    //     // Server sends: { obj: { _typename: "TList", arr: [TH2D] } }
    //     // HistogramJsrootClass expects the TH2D directly, not the TList wrapper.
    //     let obj = value?.obj ?? value;
    //     if (obj?._typename === "TList" && Array.isArray(obj.arr) && obj.arr.length > 0) {
    //       console.log("%c[WS:ngnt]", "color:#a78bfa;font-weight:bold",
    //         `unwrapping TList → ${obj.arr[0]?._typename}`);
    //       obj = obj.arr[0];
    //     }

    //     const histoData = {
    //       id: pad.id,
    //       obj,
    //       opts: value?.opts ?? { render: "jsroot" },
    //     };

    //     console.log("%c[WS:ngnt]", "color:#a78bfa;font-weight:bold",
    //       `pushing id="${pad.id}" _typename="${obj?._typename}"`, histoData);

    //     try {
    //       histogramSubjectGet().next(histoData);
    //     } catch (e) {
    //       console.error("[WS:ngnt] histogramSubjectGet().next() failed:", e);
    //     }
    //   });
    // }

    if (import.meta.env.DEV) console.log("%c[WS:message]", "color:#a78bfa;font-weight:bold", parsedJson);

    // ── Workspace schema update ───────────────────────────────────────────────
    let newSchema = null;
    if (parsedJson?.payload?.workspace?.schema) {
      newSchema = parsedJson.payload.workspace.schema;
    } else if (parsedJson?.workspace?.schema) {
      newSchema = parsedJson.workspace.schema;
    } else if (parsedJson?.schema) {
      newSchema = parsedJson.schema;
    } else if (parsedJson?.payload?.inspector) {
      // Some server handlers (e.g. /api/state) send inspector under payload.inspector
      const insp = parsedJson.payload.inspector;
      newSchema = {
        group: insp?.group || undefined,
        properties: insp?.properties || {}
      };
    }

    if (newSchema) {
      const targetWorkspace = runWorkspaceRef.current || activeWorkspace;
      // Prepare metadata to merge
      const payloadMetadata = (parsedJson?.payload?.metadata && typeof parsedJson.payload.metadata === 'object') ? parsedJson.payload.metadata : {};
      const payloadState = parsedJson?.payload?.state;

      if (!targetWorkspace || targetWorkspace.id === "loader") {
        // Create a new workspace from inspector schema
        const nameInput = `api-${Date.now()}`;
        const title = (newSchema.group ? `${newSchema.group} workspace` : "API Workspace");
        // Order properties according to inspector.history if present
        const rawProps = newSchema.properties || {};
        const groupPrefix = newSchema.group ? `${newSchema.group}/` : '';
        let orderedProperties: any = {};
        const historyArr = parsedJson?.payload?.inspector?.history || newSchema.history || null;
        if (Array.isArray(historyArr)) {
          historyArr.forEach((entry: any) => {
            const name = typeof entry === 'string' ? entry : entry?.name || entry;
            if (rawProps[name] !== undefined) {
              orderedProperties[name] = rawProps[name];
            } else if (rawProps[groupPrefix + name] !== undefined) {
              orderedProperties[name] = rawProps[groupPrefix + name];
            } else {
              const matchKey = Object.keys(rawProps).find(k => k.endsWith('/' + name));
              if (matchKey) orderedProperties[name] = rawProps[matchKey];
            }
          });
          // append remaining keys
          Object.keys(rawProps).forEach((k) => {
            const short = k.startsWith(groupPrefix) ? k.slice(groupPrefix.length) : k;
            if (!(short in orderedProperties)) orderedProperties[short] = rawProps[k];
          });
        } else {
          orderedProperties = rawProps;
        }

        const newWorkspace = {
          id: nameInput,
          title,
          type: "object",
          inspector: {
            ...(newSchema.group ? { group: newSchema.group } : {}),
            properties: orderedProperties
          },
          metadata: {
            ...(payloadMetadata || {}),
            ...(payloadState ? { state: payloadState } : {})
          }
        };
        addWorkspace(newWorkspace);
        setActiveWorkspace(newWorkspace);
        runWorkspaceRef.current = null;
      } else {
        // Update existing workspace
        let updatedMetadata = { ...(targetWorkspace.metadata || {}) };
        if (payloadMetadata) updatedMetadata = { ...updatedMetadata, ...payloadMetadata };
        if (payloadState) updatedMetadata.state = payloadState;
        // Merge existing properties then reorder according to history if present
        const mergedRaw = { ...(targetWorkspace.inspector?.properties || {}), ...(newSchema.properties || {}) };
        const historyArrUpd = parsedJson?.payload?.inspector?.history || newSchema.history || null;
        let mergedOrdered: any = {};
        const groupPrefixUpd = newSchema.group ? `${newSchema.group}/` : '';
        if (Array.isArray(historyArrUpd)) {
          historyArrUpd.forEach((entry: any) => {
            const name = typeof entry === 'string' ? entry : entry?.name || entry;
            if (mergedRaw[name] !== undefined) mergedOrdered[name] = mergedRaw[name];
            else if (mergedRaw[groupPrefixUpd + name] !== undefined) mergedOrdered[name] = mergedRaw[groupPrefixUpd + name];
            else {
              const matchKey = Object.keys(mergedRaw).find(k => k.endsWith('/' + name));
              if (matchKey) mergedOrdered[name] = mergedRaw[matchKey];
            }
          });
          Object.keys(mergedRaw).forEach((k) => {
            const short = k.startsWith(groupPrefixUpd) ? k.slice(groupPrefixUpd.length) : k;
            if (!(short in mergedOrdered)) mergedOrdered[short] = mergedRaw[k];
          });
        } else {
          mergedOrdered = mergedRaw;
        }

        const updatedWorkspace = {
          ...targetWorkspace,
          inspector: {
            ...targetWorkspace.inspector,
            ...(newSchema.group ? { group: newSchema.group } : {}),
            properties: mergedOrdered
          },
          metadata: updatedMetadata
        };
        updateWorkspace(targetWorkspace.id, updatedWorkspace);
        const freshWorkspace = workspaces.find(ws => ws.id === targetWorkspace.id) || updatedWorkspace;
        setActiveWorkspace({ ...freshWorkspace });
        runWorkspaceRef.current = null;
      }
    } else if (parsedJson?.payload?.state) {
      // If state is present but no newSchema, update only metadata.state for the active workspace
      const targetWorkspace = runWorkspaceRef.current || activeWorkspace;
      if (targetWorkspace && targetWorkspace.id !== "loader") {
        let updatedMetadata = { ...(targetWorkspace.metadata || {}) };
        updatedMetadata.state = parsedJson.payload.state;
        const updatedWorkspace = {
          ...targetWorkspace,
          metadata: updatedMetadata
        };
        updateWorkspace(targetWorkspace.id, updatedWorkspace);
        const freshWorkspace = workspaces.find(ws => ws.id === targetWorkspace.id) || updatedWorkspace;
        setActiveWorkspace({ ...freshWorkspace });
        runWorkspaceRef.current = null;
      }
    }
  }, [activeWorkspace, pushClientCount, updateWorkspace, workspaces]);


  // Register WebSocket listener with connection callbacks. Passing wsUrl makes
  // the hook report the wsAuthManager lifecycle (ready = authenticated or
  // anonymous-open) instead of raw socket open.
  useNdmspcWebsocket(handleWebsocketMessage, null, {
    wsUrl,
    onConnectionEstablished: handleConnectionEstablished,
    onConnectionFailed: handleConnectionFailed,
    onConnectionClosed: handleConnectionClosed
  });

  // --- HANDLERS ---
  const handleConfigApply = (data: any) => {
    updateConfig(activeWorkspace.id, data);
  };

  // When the server demanded sign-in and the user then authenticates, retry the
  // websocket automatically with the fresh token.
  useEffect(() => {
    if (!isAuthenticated) return;
    if (!wsAuthRequired && !wsAuthError) return;
    if (!keycloakToken) return;
    const target = connectedWsUrlRef.current || wsUrl;
    if (!target) return;
    wsAuthManager.reauthenticate(target, keycloakToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, wsAuthRequired, keycloakToken]);

  // After returning from the Keycloak login redirect the page was reloaded and
  // the auth manager has no state. If a sign-in-to-connect intent was stored
  // for the current server, connect automatically once the session is ready.
  useEffect(() => {
    if (!isAuthenticated || !keycloakToken) return;
    const pendingApiUrl = getAutoConnectApiUrl();
    if (!pendingApiUrl) return;
    clearAutoConnectApiUrl();

    const currentActiveServer = getActiveServer();
    const currentApiUrl = (currentActiveServer?.url || "http://localhost:8080/api").replace(/\/$/, "");
    if (currentApiUrl !== pendingApiUrl) return;

    // Ensure the active server is selected, then connect.
    const server = useApiStore.getState().servers.find((s) => (s.url || "").replace(/\/$/, "") === pendingApiUrl);
    if (server && server.id !== useApiStore.getState().activeServerId) {
      useApiStore.getState().setActiveServer(server.id);
    }
    performWebSocketConnection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, keycloakToken]);

  const handleFormApply = async (form: any) => {
    if (!wsConnected) return;

    updateFormConfig(activeWorkspace.id, form);

    try {
      await postQuestionnaireResponse(apiUrl, form);
    } catch (error) {
      console.error("Failed to save form response:", error);
    }
  };

  const handleRenameWorkspace = () => {
    if (!activeWorkspace || activeWorkspace.id === "loader") return;
    const nextTitle = window.prompt("Workspace name", activeWorkspace.title || "Workspace");
    if (!nextTitle) return;
    updateWorkspaceTitle(activeWorkspace.id, nextTitle);
    setActiveWorkspace({ ...activeWorkspace, title: nextTitle });
  };

  const handleDeleteWorkspace = () => {
    if (!activeWorkspace || activeWorkspace.id === "loader") return;
    if (confirm(`Are you sure you want to delete workspace "${activeWorkspace.title}"?`)) {
      deleteWorkspace(activeWorkspace.id);
      // setActiveWorkspace will be handled by the useEffect that watches for deletions
    }
  };

  const handleDeleteProperty = async (key: string) => {
    const group = activeWorkspace?.inspector?.group || "";
    const prefix = group ? `${group}/` : "";
    const fullPath = `${prefix}${key}`;
    console.log(`[DELETE] ${apiUrl}/${fullPath}`);
    try {
      const response = await wsFetch(apiUrl, fullPath, { method: "DELETE" });
      console.log(`[DELETE] ${apiUrl}/${fullPath} → ${response.status} ${response.statusText}`);
    } catch (err) {
      console.error(`[DELETE] ${apiUrl}/${fullPath} failed:`, err);
    }
  };



  const handleRun = async (workspaceId: string) => {
    const workspace = workspaces.find(w => w.id === workspaceId);
    const config = liveConfigs[workspaceId] || (workspace ? generateDefaults(workspace.inspector?.properties) : null);
    if (!config) return;
    runWorkspaceRef.current = workspace;

    const keys = Object.keys(config);
    const initialItems = keys.map(key => ({
      key,
      status: 'pending' as const,
      message: undefined,
      inputData: config[key]
    }));
    setProgressItems(initialItems);
    setIsExecuting(false);

    try {
      const response = await wsFetch(apiUrl, "state", { method: "GET" });
      const data = await response.json();

      const serverInspector = data?.payload?.inspector;
      const serverHistory: string[] = Array.isArray(serverInspector?.history)
        ? serverInspector.history
        : [];

      const serverProperties = serverInspector?.properties ?? {};
      const localProperties = workspace?.inspector?.properties ?? {};

      const historySet = new Set(serverHistory);
      const selected = new Set<string>();

      // Process keys in small async batches to avoid blocking the main thread
      const BATCH_SIZE = 50;
      let foundDifference = false;
      for (let start = 0; start < keys.length; start += BATCH_SIZE) {
        const end = Math.min(start + BATCH_SIZE, keys.length);
        for (let i = start; i < end; i++) {
          const key = keys[i];
          if (!foundDifference) {
            const inHistory = historySet.has(key);
            if (inHistory) {
              const serverVal = serverProperties[key] ?? null;
              const localVal = localProperties[key] ?? null;
              if (JSON.stringify(serverVal) !== JSON.stringify(localVal)) {
                foundDifference = true;
              }
            } else {
              foundDifference = true;
            }
          }

          if (foundDifference) selected.add(key);
        }

        // Yield to the event loop between batches
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      // When the local workspace already matches the server history (for
      // example after deleting the final step), run the last remaining step.
      if (selected.size === 0 && keys.length > 0) {
        selected.add(keys[keys.length - 1]);
      }

      setSelectedRequestKeys(selected);
    } catch (e) {
      const lastKey = keys[keys.length - 1];
      setSelectedRequestKeys(new Set(lastKey ? [lastKey] : []));
    }

    setShowProgress(true);
  };

  const handleExecute = async () => {
    setIsExecuting(true); // Mark as executing

    const ws = runWorkspaceRef.current || activeWorkspace;
    const config = liveConfigs[ws?.id];
    if (!config) return;

    const group = ws?.inspector?.group || "";
    const prefix = group ? `${group}/` : "";
    const keys = Object.keys(config);

    // Start making requests (only for selected items)
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      // Skip if not selected
      if (!selectedRequestKeys.has(key)) {
        continue;
      }

      const value = config[key];

      try {
        const response = await wsFetch(apiUrl, `${prefix}${key}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // Instruct server not to broadcast workspace/state to websocket for these batch requests
            "X-Ndmspc-Suppress-Workspace-Publish": "1",
          },
          body: JSON.stringify(value),
        });
        const parsed = await response.json();

        // If server returned an error or results payload inside the OK response, treat as a warning and stop the batch
        if (parsed && (parsed.error || parsed.results)) {
          const payload = parsed.error ?? parsed.results;
          const errMsg = typeof payload === 'string' ? payload : JSON.stringify(payload);
          setProgressItems(prev => [
            ...prev.slice(0, i),
            { ...prev[i], status: 'warning' as const, message: errMsg },
            ...prev.slice(i + 1)
          ]);
          // stop executing further requests in the batch
          break;
        }

        // Update progress item to success
        setProgressItems(prev => [
          ...prev.slice(0, i),
          { ...prev[i], status: 'success' as const },
          ...prev.slice(i + 1)
        ]);
      } catch (error) {
        console.error(`Failed to POST to /api/${prefix}${key}:`, error);

        // Update progress item to error
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        setProgressItems(prev => [
          ...prev.slice(0, i),
          { ...prev[i], status: 'error' as const, message: errorMsg },
          ...prev.slice(i + 1)
        ]);
        // stop executing further requests on network/error
        break;
      }
    }

    // Mark execution as complete
    setIsExecuting(false);
  };

  // Auto-close effect when execution completes successfully
  useEffect(() => {
    // Check if all selected requests have finished successfully
    const selectedItems = progressItems.filter(item => selectedRequestKeys.has(item.key));
    const allSuccessful = selectedItems.length > 0 &&
      selectedItems.every(item => item.status === 'success');

    if (!isExecuting && allSuccessful && autoCloseProgress) {
      setShowProgress(false);
      setTimeout(() => {
        setProgressItems([]);
        setExpandedRequestKeys(new Set());
        setSelectedRequestKeys(new Set());
      }, 300);
    }
  }, [isExecuting, autoCloseProgress, progressItems, selectedRequestKeys]);

  const handleApiFetch = async () => {
    try {
      const response = await wsFetch(apiUrl, "state", { method: "GET" });
      const parsedJson = await response.json();

      console.log("[API FETCH] Received response:", parsedJson, DEFAULT_SCHEMA);

      // Reuse same workspace/schema merge logic as websocket handler
      let newSchema: any = null;
      if (parsedJson?.payload?.workspace?.schema) {
        newSchema = parsedJson.payload.workspace.schema;
      } else if (parsedJson?.workspace?.schema) {
        newSchema = parsedJson.workspace.schema;
      } else if (parsedJson?.schema) {
        newSchema = parsedJson.schema;
      } else if (parsedJson?.payload?.inspector) {
        const insp = parsedJson.payload.inspector;
        newSchema = {
          group: insp?.group || "ngnt",
          properties: Object.keys(insp?.properties).length === 0 ? DEFAULT_SCHEMA?.inspector?.properties : insp?.properties || {}
        };
      }
      console.log("[API FETCH] Extracted schema:", newSchema);

      const payloadMetadata = (parsedJson?.payload?.metadata && typeof parsedJson.payload.metadata === 'object') ? parsedJson.payload.metadata : {};
      const payloadState = parsedJson?.payload?.state;

      if (newSchema) {
        const targetWorkspace = runWorkspaceRef.current || activeWorkspace;
        if (!targetWorkspace || targetWorkspace.id === "loader") {
          const nameInput = `api-${Date.now()}`;
          const title = (newSchema.group ? `${newSchema.group} workspace` : "API Workspace");
          const rawProps = newSchema.properties || DEFAULT_SCHEMA?.inspector?.properties || {};
          const groupPrefix = newSchema.group ? `${newSchema.group}/` : 'ngnt/';
          let orderedProperties: any = {};
          const historyArr = parsedJson?.payload?.inspector?.history || newSchema.history || null;
          if (Array.isArray(historyArr)) {
            historyArr.forEach((entry: any) => {
              const name = typeof entry === 'string' ? entry : entry?.name || entry;
              if (rawProps[name] !== undefined) {
                orderedProperties[name] = rawProps[name];
              } else if (rawProps[groupPrefix + name] !== undefined) {
                orderedProperties[name] = rawProps[groupPrefix + name];
              } else {
                const matchKey = Object.keys(rawProps).find(k => k.endsWith('/' + name));
                if (matchKey) orderedProperties[name] = rawProps[matchKey];
              }
            });
            Object.keys(rawProps).forEach((k) => {
              const short = k.startsWith(groupPrefix) ? k.slice(groupPrefix.length) : k;
              if (!(short in orderedProperties)) orderedProperties[short] = rawProps[k];
            });
          } else {
            orderedProperties = rawProps;
          }

          const newWorkspace = {
            id: nameInput,
            title,
            type: "object",
            inspector: {
              ...(newSchema.group ? { group: newSchema.group } : {}),
              properties: orderedProperties
            },
            metadata: {
              ...(payloadMetadata || {}),
              ...(payloadState ? { state: payloadState } : {})
            }
          };
          addWorkspace(newWorkspace);
          setActiveWorkspace(newWorkspace);
          runWorkspaceRef.current = null;
        } else {
          let updatedMetadata = { ...(targetWorkspace.metadata || {}) };
          if (payloadMetadata) updatedMetadata = { ...updatedMetadata, ...payloadMetadata };
          if (payloadState) updatedMetadata.state = payloadState;

          const mergedRaw = { ...(targetWorkspace.inspector?.properties || {}), ...(newSchema.properties || {}) };
          const historyArrUpd = parsedJson?.payload?.inspector?.history || newSchema.history || null;
          let mergedOrdered: any = {};
          const groupPrefixUpd = newSchema.group ? `${newSchema.group}/` : '';
          if (Array.isArray(historyArrUpd)) {
            historyArrUpd.forEach((entry: any) => {
              const name = typeof entry === 'string' ? entry : entry?.name || entry;
              if (mergedRaw[name] !== undefined) mergedOrdered[name] = mergedRaw[name];
              else if (mergedRaw[groupPrefixUpd + name] !== undefined) mergedOrdered[name] = mergedRaw[groupPrefixUpd + name];
              else {
                const matchKey = Object.keys(mergedRaw).find(k => k.endsWith('/' + name));
                if (matchKey) mergedOrdered[name] = mergedRaw[matchKey];
              }
            });
            Object.keys(mergedRaw).forEach((k) => {
              const short = k.startsWith(groupPrefixUpd) ? k.slice(groupPrefixUpd.length) : k;
              if (!(short in mergedOrdered)) mergedOrdered[short] = mergedRaw[k];
            });
          } else {
            mergedOrdered = mergedRaw;
          }

          const updatedWorkspace = {
            ...targetWorkspace,
            inspector: {
              ...targetWorkspace.inspector,
              ...(newSchema.group ? { group: newSchema.group } : {}),
              properties: mergedOrdered
            },
            metadata: updatedMetadata
          };
          updateWorkspace(targetWorkspace.id, updatedWorkspace);
          const freshWorkspace = workspaces.find(ws => ws.id === targetWorkspace.id) || updatedWorkspace;
          setActiveWorkspace({ ...freshWorkspace });
          runWorkspaceRef.current = null;
        }
      } else if (parsedJson?.payload?.state) {
        const targetWorkspace = runWorkspaceRef.current || activeWorkspace;
        if (targetWorkspace && targetWorkspace.id !== "loader") {
          let updatedMetadata = { ...(targetWorkspace.metadata || {}) };
          updatedMetadata.state = parsedJson.payload.state;
          const updatedWorkspace = {
            ...targetWorkspace,
            metadata: updatedMetadata
          };
          updateWorkspace(targetWorkspace.id, updatedWorkspace);
          const freshWorkspace = workspaces.find(ws => ws.id === targetWorkspace.id) || updatedWorkspace;
          setActiveWorkspace({ ...freshWorkspace });
          runWorkspaceRef.current = null;
        }
      }
    } catch (error) {
      console.error('GET /api/state failed:', error);
    }
  };

  const handleExport = useCallback((workspaceId: string) => {
    const ws = workspaces.find(w => w.id === workspaceId);
    const config = liveConfigs[workspaceId];
    if (!ws || !config) return;

    const exportData = JSON.parse(JSON.stringify(ws));
    const inject = (props: any, values: any) => {
      Object.keys(props).forEach(k => {
        if (props[k].type === 'object') inject(props[k].properties || {}, values[k] || {});
        else props[k].default = values[k];
      });
    };
    inject(exportData.inspector?.properties || exportData.properties, config);

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const fileName = `${ws.title.replace(/\s+/g, '_').toLowerCase()}.json`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
  }, [workspaces, liveConfigs]);

  const handleResetHistory = useCallback(async () => {
    if (!window.confirm("Are you sure you want to reset the API history? This action cannot be undone.")) {
      return;
    }
    try {
      const response = await wsFetch(apiUrl, "state", { method: "DELETE" });
      const data = await response.json();

      if (data.result === "success") {
        // History reset successfully
      } else {
        alert("Failed to reset history: " + (data.error || "Unknown error"));
      }
    } catch (error) {
      console.error("Reset history failed:", error);
      alert("Error resetting history: " + (error instanceof Error ? error.message : "Unknown error"));
    }
  }, [apiUrl]);

  const toggleFullscreen = () => {
    if (!viewportRef.current) return;
    !document.fullscreenElement ? viewportRef.current.requestFullscreen() : document.exitFullscreen();
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const resize = useCallback((e: MouseEvent) => {
    if (!isResizing.current) return;
    const newWidth = e.clientX - 72;
    if (newWidth > 200 && newWidth < 900) setInspectorWidth(newWidth);
  }, []);

  useEffect(() => {
    const stopResizing = () => {
      isResizing.current = false;
      document.body.style.cursor = "default";
    };
    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResizing);
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [resize]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        // Import the workspace (this will also clear pads automatically)
        importWorkspace(JSON.stringify(json));
        // Set active workspace from store to ensure latest schema
        const freshWorkspace = useStore.getState().workspaces.find(ws => ws.id === json.id);
        setActiveWorkspace(freshWorkspace);
      } catch (err) { alert("Invalid JSON"); }
    };
    reader.readAsText(file);
  };

  const handleCloseProgress = () => {
    setShowProgress(false);
    setTimeout(() => {
      setProgressItems([]);
      setExpandedRequestKeys(new Set());
      setSelectedRequestKeys(new Set());
      setIsExecuting(false);
    }, 300);
  };

  // When Run/Progress dialog opens, read server heartbeat from /state and set heartbeat to 1000ms.
  // When it closes, restore the previous heartbeat if available.
  useEffect(() => {
    const srv = getActiveServer();
    if (!srv) return;
    const baseUrl = srv.url.replace(/\/$/, "");
    const stateUrl = "state";

    const patchHeartbeat = async (hb: number) => {
      try {
        await wsFetch(baseUrl, stateUrl, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ heartbeat: hb }),
        });
      } catch (e) {
        // ignore network errors
      }
    };

    if (showProgress) {
      (async () => {
        try {
          const res = await wsFetch(baseUrl, stateUrl, { method: 'GET' });
          const data = await res.json().catch(() => null);
          const prev = data?.payload?.state?.heartbeat ?? null;
          prevHeartbeatRef.current = (typeof prev === 'number') ? prev : null;
        } catch (e) {
          prevHeartbeatRef.current = null;
        }
        // attempt to set heartbeat to 1000ms regardless of GET outcome
        await patchHeartbeat(1000);
      })();
    } else {
      (async () => {
        const prev = prevHeartbeatRef.current;
        if (typeof prev === 'number') {
          await patchHeartbeat(prev);
        }
        prevHeartbeatRef.current = null;
      })();
    }
  }, [showProgress, apiUrl]);

  const handleToggleSelect = (index: number) => {
    if (isExecuting) return;
    const item = progressItems[index];
    const isSelected = selectedRequestKeys.has(item.key);
    const newSet = new Set<string>();

    if (isSelected) {
      for (let i = index + 1; i < progressItems.length; i++) {
        newSet.add(progressItems[i].key);
      }
    } else {
      for (let i = index; i < progressItems.length; i++) {
        newSet.add(progressItems[i].key);
      }
    }
    // (console logs removed)
    setSelectedRequestKeys(newSet);
  };

  const handleToggleExpand = (key: string) => {
    const newSet = new Set(expandedRequestKeys);
    if (newSet.has(key)) {
      newSet.delete(key);
    } else {
      newSet.add(key);
    }
    setExpandedRequestKeys(newSet);
  };

  /* Legacy 3D composition is disabled after upgrading NDMVR.
  const sceneProps = {
    isSpatialMode: true,
    isExpanded,
    activeWorkspace,
    liveJson: liveConfigs[activeWorkspace?.id],
    onFormChange: handleConfigApply,
    onFormApply: handleFormApply,
    onFileUpload: handleFileUpload,
    onUrlLoad: undefined,
    url,
    setUrl,
    isLoading,
    error,
    onExport: handleExport,
    onRun: handleRun,
    onRenameWorkspace: handleRenameWorkspace,
    onDeleteWorkspace: handleDeleteWorkspace,
    showProgress,
    progressItems,
    isExecuting,
    autoCloseProgress,
    selectedRequestKeys,
    expandedRequestKeys,
    onExecute: handleExecute,
    onCloseProgress: handleCloseProgress,
    onToggleSelect: handleToggleSelect,
    onToggleExpand: handleToggleExpand,
    setAutoCloseProgress,
    onConnectWs: connectWebSocket,
    handleApiFetch,
    handleResetHistory,
    onDeleteProperty: handleDeleteProperty,
  };
  */

  return (
    <div className="relative h-full">
      {/* <CanvasManager sceneProps={sceneProps} /> */}

      <div
        className={`relative flex h-full w-full bg-background text-foreground transition-colors duration-300 overflow-hidden font-sans ${
          isXRActive ? "hidden" : ""
        }`}
        aria-hidden={isXRActive}
      >
          <Mode2D
            isExpanded={isExpanded}
            setIsExpanded={setIsExpanded}
            isMobileSidebarOpen={isMobileSidebarOpen}
            setIsMobileSidebarOpen={setIsMobileSidebarOpen}
            activeWorkspace={activeWorkspace}
            setActiveWorkspace={setActiveWorkspace}
            workspaces={workspaces}
            LOADER_WORKSPACE={LOADER_WORKSPACE}
            inspectorWidth={inspectorWidth}
            isResizing={isResizing}
            handleConfigApply={handleConfigApply}
            handleFormApply={handleFormApply}
            handleExport={handleExport}
            liveConfigs={liveConfigs}
            handleFileUpload={handleFileUpload}
            handleApiFetch={handleApiFetch}
            handleRenameWorkspace={handleRenameWorkspace}
            handleDeleteWorkspace={handleDeleteWorkspace}
            handleDeleteProperty={handleDeleteProperty}
            handleRun={handleRun}
            handleResetHistory={handleResetHistory}
            wsConnectSuccess={wsConnectSuccess}
            wsConnectFailed={wsConnectFailed}
            wsConnecting={wsConnecting}
            wsAuthRequired={wsAuthRequired}
            connectWebSocket={connectWebSocket}
            disconnectWebSocket={disconnectWebSocket}
            lastHeartbeat={lastHeartbeat}
            wsClientCount={wsClientCount}
            wsClientHistory={wsClientHistory}
            wsClientList={wsClientList}
            wsSelfId={wsSelfId}
            wsServerStartedAt={wsServerStartedAt}
            wsHeartbeat={wsHeartbeat}
            wsUrl={wsUrl}
            showProgress={showProgress}
            setShowProgress={setShowProgress}
            isExecuting={isExecuting}
            progressItems={progressItems}
            expandedRequestKeys={expandedRequestKeys}
            selectedRequestKeys={selectedRequestKeys}
            autoCloseProgress={autoCloseProgress}
            setAutoCloseProgress={setAutoCloseProgress}
            handleToggleSelect={handleToggleSelect}
            handleToggleExpand={handleToggleExpand}
            handleExecute={handleExecute}
            handleCloseProgress={handleCloseProgress}
            showStateRegistry={showStateRegistry}
            setShowStateRegistry={setShowStateRegistry}
            isFullscreen={isFullscreen}
            toggleFullscreen={toggleFullscreen}
            viewportRef={viewportRef}
            isSpatialMode={isSpatialMode}
            setIsSpatialMode={setIsSpatialMode}
            url={url}
            setUrl={setUrl}
            isLoading={isLoading}
            error={error}
          />
      </div>
    </div>
  );
}

export default NdmspcNgntAppOld;
