/**
 * NDMSPC UI — `useNdmspcTools` hooks.
 *
 * The three ways a tool panel can be fed, each a thin `useSyncExternalStore`
 * over the matching store: a room session the component owns, a room session
 * someone else owns (the room passes its own, so both see one websocket), or a
 * room's MCP endpoint over plain HTTP.
 *
 * They are separate hooks rather than one hook with a mode switch because React
 * forbids calling hooks conditionally; `ToolsSource` picks between them by
 * rendering the matching component.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";

import type { NdmspcRoomSession, NdmspcWsPhase } from "../room";
import { NdmspcMcpToolsStore } from "../tools";
import type { NdmspcMcpToolsStoreOptions, NdmspcToolsSource, NdmspcToolsStatus } from "../tools";
import { useNdmspcRoom } from "./useNdmspcRoom";
import type { UseNdmspcRoomOptions } from "./useNdmspcRoom";

/** What a tool panel reads: its source of tools, and how to refresh/invoke them. */
export type NdmspcToolsApi = NdmspcToolsSource;

/**
 * The websocket's phase as a tool source sees it. A room that had scaled to zero
 * sits in `connecting` for as long as its pod takes to come up, which is what a
 * panel shows as `opening` rather than as "nothing to list".
 */
function statusOf(phase: NdmspcWsPhase): NdmspcToolsStatus {
  if (phase === "connecting" || phase === "authenticating") return "opening";
  return phase === "ready" ? "ready" : "idle";
}

/** Options for {@link useHttpTools}. */
export interface UseHttpToolsOptions {
  /** Room API base URL (e.g. `http://localhost:8080/api`) or a full `/api/mcp` URL. */
  apiUrl: string;
  /** Supplies the `Authorization` header for the MCP requests. */
  getAuthHeaders?: () => Record<string, string>;
  /** `fetch` implementation for the MCP client; defaults to the global one. */
  fetchImpl?: typeof fetch;
}

/**
 * Tools from a room session this component opens and owns (the standalone
 * case): the full room connection, not just its tool list.
 */
export function useOwnedRoomTools(options: UseNdmspcRoomOptions): NdmspcToolsApi {
  const room = useNdmspcRoom(options);
  return {
    tools: room.tools,
    toolsLoading: room.toolsLoading,
    toolsError: room.toolsError,
    toolsHint: room.toolsHint,
    status: statusOf(room.phase),
    refresh: () => void room.refreshTools(),
    warm: room.warm,
    invoke: room.invoke,
  };
}

/**
 * Tools from a room session owned elsewhere — the room passes the session it
 * already connected, so the panel adds no second websocket and stays in step
 * with the room's own refresh.
 */
export function useProvidedRoomTools(session: NdmspcRoomSession): NdmspcToolsApi {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  return {
    tools: state.tools,
    toolsLoading: state.toolsLoading,
    toolsError: state.toolsError,
    toolsHint: state.toolsHint,
    status: statusOf(state.phase),
    refresh: () => void session.refreshTools(),
    warm: session.warm,
    invoke: session.invoke,
  };
}

/** Tools from a room's MCP endpoint over HTTP; no websocket is opened. */
export function useHttpTools(options: UseHttpToolsOptions): NdmspcToolsApi {
  const { apiUrl, fetchImpl } = options;

  const store = useMemo(() => {
    const storeOptions: NdmspcMcpToolsStoreOptions = { apiUrl };
    if (fetchImpl !== undefined) storeOptions.fetchImpl = fetchImpl;
    return new NdmspcMcpToolsStore(storeOptions);
  }, [apiUrl, fetchImpl]);

  // Pushed in (the client reads it at request time), so a re-render never
  // rebuilds the store or drops a request.
  const getAuthHeaders = options.getAuthHeaders;
  useEffect(() => {
    store.setAuthHeadersProvider(getAuthHeaders);
  }, [store, getAuthHeaders]);

  useEffect(() => {
    store.start();
    return () => store.dispose();
  }, [store]);

  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  return {
    tools: state.tools,
    toolsLoading: state.toolsLoading,
    toolsError: state.toolsError,
    // The MCP endpoint is asked whatever the link is; if it refuses, that is the
    // list's own failure, not a reason to hold a hint here.
    toolsHint: "",
    // HTTP has no connection to open: a request either answers or fails, so there
    // is no waiting state to show — and no room scaling up behind it.
    status: "ready",
    refresh: () => void store.refresh(),
    warm: store.warm,
    invoke: store.invoke,
  };
}
