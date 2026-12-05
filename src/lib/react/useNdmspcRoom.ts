/**
 * NDMSPC UI — `useNdmspcRoom` hook.
 *
 * Creates and owns an {@link NdmspcRoomSession} for the mounted component and
 * exposes its snapshot plus the bound actions. The session is rebuilt only when
 * the endpoint or the room identity changes; the token/header providers and
 * message handlers are pushed into it, so a re-render never tears the connection
 * (or an in-flight request) down.
 */
import { useMemo, useEffect, useSyncExternalStore } from "react";

import { NdmspcRoomSession } from "../room";
import { forwardRoomFrame } from "../room/forwardRoomFrame";
import type {
  NdmspcMessageHandler,
  NdmspcRoomFiles,
  NdmspcRoomSessionOptions,
  NdmspcRoomSnapshot,
} from "../room";

/** Options for {@link useNdmspcRoom}. */
export interface UseNdmspcRoomOptions {
  /** Room API base URL, e.g. `http://localhost:8080/api`. */
  apiUrl: string;
  /** Explicit websocket URL; derived from `apiUrl` when omitted. */
  wsUrl?: string;
  /** Room id (`?room=<id>`), for a server fronted by the router. */
  room?: string;
  /** Room access token (`?token=<hex>`), for a room that enforces one. */
  token?: string;
  /** Bearer token for the `authenticate` frame; empty for an anonymous server. */
  bearerToken?: string | null;
  /** Supplies the `Authorization` header for MCP `POST {api}/mcp`. */
  getAuthHeaders?: () => Record<string, string>;
  /** Extra websocket message handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /** How many websocket messages the log keeps (shown in the room's Logs dialog). Defaults to 100. */
  maxLogEntries?: number;
  /** Whether to connect as soon as the URL is set. Defaults to `true`. */
  autoConnect?: boolean;
  /** `fetch` implementation for the MCP client; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Whether the room is opened with a link that may only read (see the session). */
  readOnly?: boolean;
  /**
   * How long a tool call's reply is waited for, in milliseconds. Defaults to five minutes — a reshape
   * over a real tree takes minutes, and a report that nothing answered while the room is still working
   * is worse than waiting.
   */
  timeoutMs?: number;
}

/** Room websocket + tool state plus the actions exposed to components. */
export interface NdmspcRoomApi extends NdmspcRoomSnapshot {
  /** The underlying session, for advanced use. */
  session: NdmspcRoomSession;
  /** The websocket URL in use. */
  wsUrl: string;
  /** The MCP endpoint in use. */
  mcpUrl: string;
  connect: () => void;
  disconnect: () => void;
  reauthenticate: (token?: string) => void;
  /**
   * Follow the room's live updates (the Sync checkbox), on by default. Off freezes this client's views at
   * the state they are showing and blocks its actions; on re-syncs to the room's latest in one step.
   */
  setSync: (on: boolean) => void;
  refreshTools: () => Promise<void>;
  /**
   * Asks the room to load the macro behind one tool, without running it (`ndmspc/warmup`) — what a view
   * calls when its user selects a tool, so the load lands there rather than inside the first Run. Best
   * effort and silent.
   */
  warm: (name: string) => Promise<void>;
  /** Invokes a tool over the websocket; resolves with the reply payload. */
  invoke: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  /** Sends a raw websocket frame (for advanced use). */
  send: (frame: Record<string, unknown>) => boolean;
  /** Forgets the websocket message log collected so far. */
  clearMessages: () => void;
  /**
   * Uploads a file into the room (ephemeral); resolves with the name, path and size it stored.
   * `signal` aborts the transfer; `onProgress` reports the bytes moved and the total.
   */
  upload: (
    file: File,
    options?: {
      name?: string;
      force?: boolean;
      onProgress?: (loaded: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<{ name: string; path: string; bytes: number }>;
  /** Lists the room's files, its storage usage, and the ceilings its deployment set (ephemeral). */
  files: () => Promise<NdmspcRoomFiles>;
  /** Removes one of the room's files, freeing its storage. */
  deleteFile: (name: string) => Promise<void>;
  /** Downloads one of the room's files to the browser; `signal` aborts the transfer. */
  download: (
    name: string,
    options?: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal },
  ) => Promise<{ name: string; bytes: number }>;
}

/** Subscribes React to one NDMSPC room connection. */
export function useNdmspcRoom(options: UseNdmspcRoomOptions): NdmspcRoomApi {
  const { apiUrl, wsUrl, room, token, autoConnect, fetchImpl, readOnly, timeoutMs, maxLogEntries } =
    options;

  const session = useMemo(() => {
    const sessionOptions: NdmspcRoomSessionOptions = {
      apiUrl,
      autoConnect,
      onFrame: forwardRoomFrame,
    };
    if (wsUrl !== undefined) sessionOptions.wsUrl = wsUrl;
    if (room !== undefined) sessionOptions.room = room;
    if (token !== undefined) sessionOptions.token = token;
    if (fetchImpl !== undefined) sessionOptions.fetchImpl = fetchImpl;
    if (readOnly !== undefined) sessionOptions.readOnly = readOnly;
    if (timeoutMs !== undefined) sessionOptions.timeoutMs = timeoutMs;
    if (maxLogEntries !== undefined) sessionOptions.maxLogEntries = maxLogEntries;
    return new NdmspcRoomSession(sessionOptions);
  }, [apiUrl, wsUrl, room, token, autoConnect, fetchImpl, readOnly, timeoutMs, maxLogEntries]);

  // The providers are pushed in (the session reads them at call time), so a
  // re-render never rebuilds the session or tears the connection down. Declared
  // before the start effect so the token provider is in place on first connect.
  const bearerToken = options.bearerToken ?? null;
  useEffect(() => {
    session.setTokenProvider(() => bearerToken);
    if (bearerToken) session.reauthenticate(bearerToken);
  }, [session, bearerToken]);
  useEffect(() => {
    session.setAuthHeadersProvider(options.getAuthHeaders);
  }, [session, options.getAuthHeaders]);
  useEffect(() => {
    session.setHandlers(options.handlers);
  }, [session, options.handlers]);

  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);

  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);

  return {
    ...state,
    session,
    wsUrl: session.wsUrl,
    mcpUrl: session.mcpUrl,
    connect: session.connect,
    disconnect: session.disconnect,
    reauthenticate: session.reauthenticate,
    setSync: session.setSync,
    refreshTools: session.refreshTools,
    warm: session.warm,
    invoke: session.invoke,
    send: session.send,
    clearMessages: session.clearMessages,
    upload: session.upload,
    files: session.files,
    deleteFile: session.deleteFile,
    download: session.download,
  };
}
