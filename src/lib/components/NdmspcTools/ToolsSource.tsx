/**
 * NDMSPC UI — where a tool panel's tools come from.
 *
 * The one place the transport is decided: a room session the caller passes in
 * (the room case — no second websocket), a session the panel opens itself (the
 * standalone case), or the room's MCP endpoint over HTTP. Each is a component
 * of its own because hooks cannot be called conditionally; this dispatcher just
 * picks one and hands the resulting api to `children`.
 */
import type { ReactNode } from "react";

import { useHttpTools, useOwnedRoomTools, useProvidedRoomTools } from "../../react";
import type { NdmspcToolsApi } from "../../react";
import type { NdmspcMessageHandler, NdmspcRoomSession } from "../../room";
import type { NdmspcToolsMode } from "../../tools";

/** How a tool panel connects, shared by both panels. */
export interface NdmspcToolsBaseProps {
  /**
   * Room API base URL, e.g. `http://localhost:8080/api`. Required for `mode="http"`
   * and for a websocket the panel opens itself; unused when `session` is given.
   */
  apiUrl: string;
  /** `"ws"` (a room's websocket) or `"http"` (its MCP endpoint). Defaults to `"ws"`. */
  mode?: NdmspcToolsMode;
  /**
   * An already-connected room session to read tools from (websocket mode). When
   * given, `wsUrl`/`room`/`token`/`bearerToken`/`getAuthHeaders`/`handlers` are
   * ignored — the session already has them.
   */
  session?: NdmspcRoomSession;
  /** Explicit websocket URL; derived from `apiUrl` when omitted. */
  wsUrl?: string;
  /** Room id (`?room=<id>`), for a server fronted by the room router. */
  room?: string;
  /** Room access token (`?token=<hex>`), for a room that enforces one. */
  token?: string;
  /** Bearer token for the `authenticate` frame of a session the panel opens. */
  bearerToken?: string | null;
  /** Supplies the `Authorization` header for the MCP requests. */
  getAuthHeaders?: () => Record<string, string>;
  /** Extra websocket message handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /** `fetch` implementation for the MCP client; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Heading shown above the list. Defaults to `"Tools"`. */
  title?: string;
  /**
   * Whether the panel shows its own refresh button. Defaults to `session ===
   * undefined`: a room already has one in its toolbar, a standalone panel does not.
   */
  showRefresh?: boolean;
  className?: string;
}

/** Props for the internal source dispatcher. */
export interface ToolsSourceProps extends NdmspcToolsBaseProps {
  /** Receives the api of whichever transport was chosen. */
  children: (api: NdmspcToolsApi) => ReactNode;
}

export default function ToolsSource({
  apiUrl,
  mode = "ws",
  session,
  wsUrl,
  room,
  token,
  bearerToken,
  getAuthHeaders,
  handlers,
  fetchImpl,
  children,
}: ToolsSourceProps) {
  if (mode === "http") {
    return (
      <HttpSource
        apiUrl={apiUrl}
        getAuthHeaders={getAuthHeaders}
        fetchImpl={fetchImpl}
        children={children}
      />
    );
  }
  if (session !== undefined) {
    return <ProvidedSource session={session} children={children} />;
  }
  return (
    <OwnedSource
      apiUrl={apiUrl}
      wsUrl={wsUrl}
      room={room}
      token={token}
      bearerToken={bearerToken}
      getAuthHeaders={getAuthHeaders}
      handlers={handlers}
      fetchImpl={fetchImpl}
      children={children}
    />
  );
}

/** Tools from a room connection the panel opens and owns. */
function OwnedSource({
  apiUrl,
  wsUrl,
  room,
  token,
  bearerToken,
  getAuthHeaders,
  handlers,
  fetchImpl,
  children,
}: Omit<ToolsSourceProps, "mode" | "session" | "title" | "showRefresh" | "className">) {
  const api = useOwnedRoomTools({
    apiUrl,
    wsUrl,
    room,
    token,
    bearerToken,
    getAuthHeaders,
    handlers,
    fetchImpl,
  });
  return <>{children(api)}</>;
}

/** Tools from the room session the caller already connected. */
function ProvidedSource({
  session,
  children,
}: {
  session: NdmspcRoomSession;
  children: (api: NdmspcToolsApi) => ReactNode;
}) {
  const api = useProvidedRoomTools(session);
  return <>{children(api)}</>;
}

/** Tools from the room's MCP endpoint over HTTP. */
function HttpSource({
  apiUrl,
  getAuthHeaders,
  fetchImpl,
  children,
}: {
  apiUrl: string;
  getAuthHeaders?: () => Record<string, string>;
  fetchImpl?: typeof fetch;
  children: (api: NdmspcToolsApi) => ReactNode;
}) {
  const api = useHttpTools({ apiUrl, getAuthHeaders, fetchImpl });
  return <>{children(api)}</>;
}
