import type { NdmspcAuthConfig } from "../../auth/types";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";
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
   * Room router base URL for the room management view (e.g.
   * `http://localhost:8080`). Defaults to the UI's own origin.
   */
  roomsBaseUrl?: string;
  /** Seconds between automatic room-list refreshes (`0` = manual only). */
  roomsRefreshSeconds?: number;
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
}

export default function NdmspcApp({
  auth,
  roomsBaseUrl,
  roomsRefreshSeconds,
  roomsAdmins,
}: NdmspcAppProps) {
  const content = (
    <NdmspcRooms
      baseUrl={roomsBaseUrl}
      refreshSeconds={roomsRefreshSeconds}
      admins={roomsAdmins}
      title="NDMSPC Rooms"
    />
  );

  if (!auth) return content;

  return (
    <NdmspcAuthProvider config={auth}>
      <NdmspcLogin>{content}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
