import { useEffect, useState } from "react";
import { Plug, RefreshCw, ScrollText, Unplug } from "lucide-react";

import {
  NDMSPC_ROOM_DEFAULT_API_URL,
  NdmspcAuthProvider,
  NdmspcGroupTools,
  NdmspcLogin,
  NdmspcMcpTools,
  RoomMessageLog,
  roomMcpUrl,
  roomWsUrl,
  useNdmspcRoom,
  useOptionalNdmspcAuth,
} from "@/lib";
import type { NdmspcToolsMode, NdmspcWsPhase } from "@/lib";
import { Button } from "@/lib/components/ui/button";
import { Input } from "@/lib/components/ui/input";
import { cn } from "@/lib/utils";

import { AUTH_SERVICE } from "../services";
import type { NdmspcService } from "../services";
import { ROOM_API_URL, ROOM_TOOLS_VIEW } from "./shared";

/**
 * The tool panel on its own — the library component mounted at app level, behind
 * the same auth gate the other views have, with the chrome a room would
 * otherwise provide.
 */
export default function ToolsView({ service }: { service: NdmspcService }) {
  const tools = <ToolsWorkspace initialMode={service.mode ?? "ws"} />;
  // The same as the room view above: without a method to sign in with, there is no gate to pass.
  if (AUTH_SERVICE === undefined) return tools;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{tools}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

/**
 * Where to point the panel and how to reach it.
 *
 * Websocket mode owns a room session, so it shows what a room shows: the
 * connection state, Connect/Disconnect and the websocket messages. HTTP mode has
 * no connection to open or close — the panel lists and invokes per request — so
 * it keeps only the URL (applied with Enter) and the transport.
 *
 * It opens disconnected either way: nothing is dialled until `Connect` (or the
 * URL field's Enter) asks for it.
 */
function ToolsWorkspace({ initialMode }: { initialMode: NdmspcToolsMode }) {
  const auth = useOptionalNdmspcAuth();
  const bearerToken = auth?.token ?? null;
  const getAuthHeaders = auth?.getAuthHeaders;

  const [mode, setMode] = useState<NdmspcToolsMode>(initialMode);
  const [draftUrl, setDraftUrl] = useState(ROOM_API_URL);
  const [activeUrl, setActiveUrl] = useState(ROOM_API_URL);
  const [showLogs, setShowLogs] = useState(false);
  const [wantConnection, setWantConnection] = useState(false);
  /** Bumped to remount the panel, which lists the tools again. */
  const [listGeneration, setListGeneration] = useState(0);
  /** Whether the user has asked for the HTTP list yet; until then: a hint. */
  const [httpListing, setHttpListing] = useState(false);

  const {
    session,
    connect: openSocket,
    disconnect: closeSocket,
    connected,
    phase,
    clients,
    messages,
  } = useNdmspcRoom({
    apiUrl: activeUrl,
    bearerToken,
    getAuthHeaders,
    autoConnect: false,
  });

  // Connects the session in hand — including one just rebuilt for a new URL,
  // which is what makes applying a URL connect rather than leave it idle.
  useEffect(() => {
    if (wantConnection) openSocket();
  }, [wantConnection, openSocket]);

  /**
   * What the URL field's Enter (and the toolbar button) does, per transport:
   * websocket mode connects, HTTP mode has nothing to open and asks for the list
   * instead. Neither ever opens a socket it does not show.
   */
  const submit = () => {
    const next = draftUrl.trim();
    if (next === "") return;
    if (isWebSocket) {
      if (next === activeUrl) openSocket();
      else setActiveUrl(next);
      setWantConnection(true);
      return;
    }
    if (next === activeUrl) getList();
    else {
      setHttpListing(true);
      setActiveUrl(next);
    }
  };

  const disconnect = () => {
    setWantConnection(false);
    closeSocket();
  };

  const selectMode = (next: NdmspcToolsMode) => {
    if (next === mode) return;
    setMode(next);
    if (next !== "http") return;
    // The tools belong to the transport they came from, and the session drops
    // them when its socket goes down, so leaving websocket closes the socket.
    // HTTP then starts on its hint rather than fetching behind the user's back.
    disconnect();
    setHttpListing(false);
  };

  const isWebSocket = mode === "ws";
  // HTTP lists on mount, so asking for the tools is mounting the panel: until
  // then the view offers the hint instead of a list nobody requested.
  const getList = () => {
    setHttpListing(true);
    setListGeneration((count) => count + 1);
  };
  const busy = phase === "connecting" || phase === "authenticating";
  // A websocket, live or being established, locks the URL: disconnect to change
  // it. HTTP holds no connection, so its URL stays editable.
  const connectionActive = isWebSocket && (connected || busy);
  const endpoint = isWebSocket ? roomWsUrl(activeUrl) : roomMcpUrl(activeUrl);

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Input
          value={draftUrl}
          disabled={connectionActive}
          onChange={(event) => setDraftUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
          }}
          placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
          aria-label="Room API URL"
          className="max-w-md"
        />
        {/* HTTP has nothing to connect: the panel opens a request per action, so
            the button asks for the tool list instead. */}
        {isWebSocket ? (
          <>
            {connected || busy ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={disconnect}
                title="Disconnect"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={submit} title="Connect">
                <Plug className="h-3.5 w-3.5" />
                Connect
              </Button>
            )}
            <ConnectionChip phase={phase} clients={clients} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowLogs(true)}
              title="Show the websocket messages"
              aria-pressed={showLogs}
            >
              <ScrollText className="h-3.5 w-3.5" />
              Logs
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={getList}
            title="Fetch the tool list"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Get list
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Transport">
          <Button
            type="button"
            size="sm"
            variant={isWebSocket ? "default" : "outline"}
            aria-pressed={isWebSocket}
            onClick={() => selectMode("ws")}
          >
            WebSocket
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isWebSocket ? "outline" : "default"}
            aria-pressed={!isWebSocket}
            onClick={() => selectMode("http")}
          >
            HTTP
          </Button>
        </div>
        <span className="w-full truncate text-[11px] text-muted-foreground" title={endpoint}>
          {isWebSocket ? "socket" : "POST"} {endpoint || "—"}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* HTTP shows the hint until the list is asked for: the panel lists on
            mount, so mounting it is what fetches. */}
        {!isWebSocket && !httpListing ? (
          <p className="p-4 text-xs text-muted-foreground">
            Press <span className="font-medium text-foreground">Get list</span> to fetch the
            room&apos;s tools over HTTP.
          </p>
        ) : ROOM_TOOLS_VIEW === "mcp" ? (
          <NdmspcMcpTools
            key={listGeneration}
            apiUrl={activeUrl}
            session={session}
            mode={mode}
            showRefresh
            title="Tools"
          />
        ) : (
          <NdmspcGroupTools
            key={listGeneration}
            apiUrl={activeUrl}
            session={session}
            mode={mode}
            showRefresh
            title="Tools"
          />
        )}
      </div>

      {showLogs ? <RoomMessageLog messages={messages} onClose={() => setShowLogs(false)} /> : null}
    </div>
  );
}

/** The connection state, as the room's toolbar shows it. */
function ConnectionChip({ phase, clients }: { phase: NdmspcWsPhase; clients: number | null }) {
  const ready = phase === "ready";
  const busy = phase === "connecting" || phase === "authenticating";
  const label = busy
    ? phase
    : ready
      ? "connected"
      : phase === "auth_error"
        ? "sign-in required"
        : "disconnected";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border/40 bg-muted/40 px-2 py-0.5 text-[11px]",
        ready
          ? "text-emerald-600"
          : phase === "auth_error"
            ? "text-destructive"
            : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          ready
            ? "bg-emerald-500"
            : busy
              ? "bg-amber-500"
              : phase === "auth_error"
                ? "bg-destructive"
                : "bg-muted-foreground",
        )}
      />
      {label}
      {ready && clients !== null ? (
        <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 px-1 text-[9px] font-bold text-emerald-600">
          {clients}
        </span>
      ) : null}
    </span>
  );
}
