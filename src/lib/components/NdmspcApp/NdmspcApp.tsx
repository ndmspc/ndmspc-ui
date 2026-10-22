import { useState } from "react";

import type { NdmspcAuthService } from "../../auth";
import type { NdmspcAuthConfig } from "../../auth/types";
import type { NdmspcRoomEntry } from "../../rooms/types";
import type { NdmspcToolsView } from "../../tools";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";
import NdmspcRoom from "../NdmspcRoom/NdmspcRoom";
import NdmspcRooms from "../NdmspcRooms/NdmspcRooms";

/** The room this tab is in, remembered in `sessionStorage` so a reload returns to it — the version
 *  notice reloads the page, and a room left open should not become the room list. Per tab, because it
 *  is that tab's room. */
const ENTERED_KEY = "ndmspc:entered-room";

/** Which room the app is showing, and how it was entered. */
type EnteredRoom = { apiUrl: string; room: NdmspcRoomEntry };

/** The room this tab was in, or `null` when there is none (or it cannot be read). */
function readEntered(): EnteredRoom | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(ENTERED_KEY);
  } catch {
    // Storage unavailable (private mode): nothing was remembered.
    raw = null;
  }
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { apiUrl, room } = parsed as Record<string, unknown>;
    if (typeof apiUrl !== "string" || apiUrl === "" || typeof room !== "object" || room === null) {
      return null;
    }
    return { apiUrl, room: room as NdmspcRoomEntry };
  } catch {
    // A value this build cannot read is treated as none rather than crashing the view.
    return null;
  }
}

/** Remembers the room this tab is in, or forgets it when it leaves. */
function writeEntered(value: EnteredRoom | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(ENTERED_KEY);
    else window.sessionStorage.setItem(ENTERED_KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable: the room simply is not restored after a reload.
  }
}

/** Only a fresh page load restores the room; a later mount (a tab switch) starts at the list, which
 *  is what a tab switch did before. */
let restoredThisLoad = false;

export interface NdmspcAppProps {
  /**
   * Authentication configuration. When provided, the app is gated behind
   * `NdmspcLogin` and its content is shown only once the user is authenticated.
   * The consuming app supplies this (from its own env), so the library still
   * reads no environment variables.
   */
  auth?: NdmspcAuthConfig;
  /**
   * A pre-built auth service to share instead of letting each mount create its
   * own. Give this to several `NdmspcApp` mounts (one per view, as an app with a
   * view switcher has) so they share a single session and one token refresh,
   * rather than each starting its own. Takes precedence over `auth`; the service
   * is not disposed when the app unmounts.
   */
  authService?: NdmspcAuthService;
  /**
   * Room router base URL for the room management view (e.g.
   * `http://localhost:8080`). Defaults to the UI's own origin.
   */
  roomsBaseUrl?: string;
  /** Seconds between automatic room-list refreshes (`0` = manual only). */
  roomsRefreshSeconds?: number;
  /**
   * How many room versions the update dialog lists before its menu scrolls. Defaults to the rooms
   * view's own ten; set it to decide that for the deployment instead of rebuilding the page.
   */
  roomsVersionRows?: number;
  /**
   * Identities that may see every room, not only their own (emails or user names), spelled the way
   * the router's own `NDMSPC_ROOM_ADMINS` spells them. This decides what the view *shows* - the
   * owner column, whether it is looking at its own rooms - while the router is what enforces it.
   */
  roomsAdmins?: string[];
  /**
   * The identity the room view acts as while nobody is signed in, so a deployment with no login still
   * has rooms that belong to someone. The app feeds it `VITE_NDMSPC_ANONYMOUS_USER`. See
   * `NdmspcRooms.currentUser`.
   */
  roomsUser?: string;
  /** How many server log lines a room's Logs dialog shows. Defaults to 100. */
  logLines?: number;
  /** How many websocket messages a room's Logs dialog keeps. Defaults to 100. */
  logMessages?: number;
  /**
   * Router base URL for the usage strip on the sign-in page. Given, the page shows the aggregate
   * totals above the card (read anonymously); absent, it shows the card alone.
   */
  statsBaseUrl?: string;
  /** Seconds between usage refreshes. Defaults to the statistics pane's own interval. */
  statsRefreshSeconds?: number;
  /**
   * Whether this app roots on the room-management view. Defaults to `true`.
   * When `false` it roots on the single-room view instead, driven by
   * `roomApiUrl`. An app that offers rooms and a room as tabs of their own
   * mounts `NdmspcRoom` directly for the room one, so it can pass its own
   * `autoConnect`/`toolsView`.
   */
  roomsEnabled?: boolean;
  /**
   * Room API URL for the single-room view (e.g. `http://localhost:8080/api`).
   * The app feeds it `VITE_NDMSPC_ROOM_API_URL`; the component falls back to
   * `http://localhost:8080/api` when unset.
   */
  roomApiUrl?: string;
  /**
   * Which tool panel the single-room view shows: `"group"` (`NdmspcGroupTools`,
   * tools picked by name-prefix group) or `"mcp"` (`NdmspcMcpTools`, one flat
   * list). Defaults to `"group"`; the app feeds it
   * `VITE_NDMSPC_ROOM_TOOLS_VIEW`.
   */
  roomToolsView?: NdmspcToolsView;
  /**
   * Show the signed-in user in the app's own header (rendered by `NdmspcLogin`). Defaults to `true`.
   * Set `false` when the host renders its own toolbar, so the user appears in one place rather than two.
   */
  showUserInfo?: boolean;
}

export default function NdmspcApp({
  auth,
  authService,
  roomsBaseUrl,
  roomsRefreshSeconds,
  roomsVersionRows,
  roomsAdmins,
  roomsUser,
  logLines,
  logMessages,
  statsBaseUrl,
  statsRefreshSeconds,
  roomsEnabled = true,
  roomApiUrl,
  roomToolsView,
  showUserInfo = true,
}: NdmspcAppProps) {
  // Entering a room from the list swaps the root for the single-room view, pointed
  // at that room's `/api` URL; "Back" clears it. `null` = showing the room list.
  // The room's own identity comes along, so the view can name it and say which
  // level its link is for instead of asking the user for a URL.
  // It is remembered per tab, so a reload (the version notice's, or any other) comes back into the
  // room rather than the list; only a fresh page load restores it, so a tab switch still lands on the
  // list.
  const [entered, setEnteredState] = useState<EnteredRoom | null>(() => {
    if (restoredThisLoad) return null;
    restoredThisLoad = true;
    return roomsEnabled ? readEntered() : null;
  });
  const setEntered = (value: EnteredRoom | null) => {
    setEnteredState(value);
    writeEntered(value);
  };

  const content =
    entered !== null ? (
      <NdmspcRoom
        apiUrl={entered.apiUrl}
        title={entered.room.id}
        accessLevel={entered.room.level ?? undefined}
        access={entered.room.access}
        {...(entered.room.image === undefined ? {} : { image: entered.room.image })}
        showUrl={false}
        toolsView={roomToolsView}
        {...(logLines === undefined ? {} : { logLines })}
        {...(logMessages === undefined ? {} : { maxMessages: logMessages })}
        onExit={() => setEntered(null)}
      />
    ) : roomsEnabled ? (
      <NdmspcRooms
        baseUrl={roomsBaseUrl}
        refreshSeconds={roomsRefreshSeconds}
        {...(roomsVersionRows === undefined ? {} : { versionRows: roomsVersionRows })}
        admins={roomsAdmins}
        currentUser={roomsUser}
        onEnterRoom={(apiUrl, room) => setEntered({ apiUrl, room })}
        title="Rooms"
      />
    ) : (
      <NdmspcRoom
        apiUrl={roomApiUrl}
        toolsView={roomToolsView}
        title="Room"
        {...(logLines === undefined ? {} : { logLines })}
        {...(logMessages === undefined ? {} : { maxMessages: logMessages })}
      />
    );

  if (!auth && !authService) return content;

  return (
    <NdmspcAuthProvider config={auth} service={authService}>
      {/* An empty stats base means the page's own origin (the router serves the page). */}
      <NdmspcLogin
        showUserInfo={showUserInfo}
        {...(statsBaseUrl === undefined ? {} : { statsBaseUrl })}
        {...(statsRefreshSeconds === undefined ? {} : { statsRefreshSeconds })}
      >
        {content}
      </NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
