import { useState } from "react";

import type { NdmspcAuthService } from "../../auth";
import type { NdmspcAuthConfig } from "../../auth/types";
import type { NdmspcRoomEntry } from "../../rooms/types";
import type { NdmspcToolsView } from "../../tools";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";
import NdmspcRoom from "../NdmspcRoom/NdmspcRoom";
import NdmspcRooms from "../NdmspcRooms/NdmspcRooms";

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
  roomsEnabled = true,
  roomApiUrl,
  roomToolsView,
  showUserInfo = true,
}: NdmspcAppProps) {
  // Entering a room from the list swaps the root for the single-room view, pointed
  // at that room's `/api` URL; "Back" clears it. `null` = showing the room list.
  // The room's own identity comes along, so the view can name it and say which
  // level its link is for instead of asking the user for a URL.
  const [entered, setEntered] = useState<{ apiUrl: string; room: NdmspcRoomEntry } | null>(null);

  const content =
    entered !== null ? (
      <NdmspcRoom
        apiUrl={entered.apiUrl}
        title={entered.room.id}
        accessLevel={entered.room.level ?? undefined}
        access={entered.room.access}
        showUrl={false}
        toolsView={roomToolsView}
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
      <NdmspcRoom apiUrl={roomApiUrl} toolsView={roomToolsView} title="Room" />
    );

  if (!auth && !authService) return content;

  return (
    <NdmspcAuthProvider config={auth} service={authService}>
      <NdmspcLogin showUserInfo={showUserInfo}>{content}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
