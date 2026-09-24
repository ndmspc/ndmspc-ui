/**
 * NDMSPC UI — `NdmspcRoomLink`.
 *
 * The one place a room link is honored. The "page URL" the rooms view hands out
 * is the room's own page: the router routes a request carrying `?room=<id>` to
 * the room, which serves this UI and hands the token on to the page's own scripts
 * as a cookie (see the ndmspc `http` docs). So a visitor who followed the link has
 * already arrived - this turns that into being *in* the room.
 *
 * A link this component acts on is `?room=<id>&token=<hex>` and, from a room that
 * enforces access, `&access=rw|ro` (the level the link was handed out at). The
 * room checks the level agrees with the token before it serves the page, so the
 * value read here is one the room already agreed with. Anything else - no link, or
 * `enabled` off - renders `children` untouched, so a page without a link behaves
 * exactly as it did.
 *
 * With authentication configured the visitor signs in first: the link is kept in
 * `sessionStorage` because a provider redirect may drop the query (direct OIDC's
 * redirect URI is origin + pathname), and the room is entered once signed in.
 */
import { useEffect, useState, type ReactNode } from "react";

import type { NdmspcAuthService } from "../../auth";
import type { NdmspcAuthConfig } from "../../auth/types";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import type { NdmspcRoomAccessLevel } from "../../rooms/types";
import { ROOM_ACCESS_PARAM, ROOM_LEVEL_PARAM, roomServingUrl } from "../../rooms/url";
import type { NdmspcToolsView } from "../../tools";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";
import NdmspcRoom from "../NdmspcRoom/NdmspcRoom";

/** The link a page was opened with: the room, the token that opens it, and its level. */
export interface NdmspcRoomLinkValue {
  /** Room id (the `?room=` value). */
  room: string;
  /** Access token that opens the room; "" for a room that enforces nothing. */
  token: string;
  /** The level the link was handed out at, or `null` when it carries no token. */
  level: NdmspcRoomAccessLevel | null;
}

export interface NdmspcRoomLinkProps {
  /** Content shown when the page carries no room link. */
  children?: ReactNode;
  /**
   * Whether the page honors a room link. Defaults to `true`; the app feeds it
   * `VITE_NDMSPC_ROOM_LINK_ENABLED`. Off means the parameters are ignored and the
   * app opens as usual.
   */
  enabled?: boolean;
  /**
   * Room router base URL used to build the room's `/api` URL. Defaults to `""` -
   * the UI's own origin, which is where the room link points.
   */
  baseUrl?: string;
  /**
   * Authentication configuration/pre-built service, as `NdmspcApp` takes them.
   * Given one, the visitor signs in before entering the room.
   */
  auth?: NdmspcAuthConfig;
  authService?: NdmspcAuthService;
  /** Which tool panel the entered room shows (`NdmspcRoom.toolsView`). */
  toolsView?: NdmspcToolsView;
  /** Heading for the entered room. Defaults to the room id. */
  title?: string;
  className?: string;
}

const LINK_KEY = "ndmspc:room-link";

/** The room link the page carries, or the one stashed by an earlier load of it. */
function resolveRoomLink(): NdmspcRoomLinkValue | null {
  const location = globalThis.location;
  const fromUrl = location !== undefined ? readRoomLink(location.search) : null;
  return fromUrl !== null ? fromUrl : readRememberedRoomLink();
}

/** Parses a room link from a query string; `null` when it names no room. */
function readRoomLink(search: string): NdmspcRoomLinkValue | null {
  const params = new URLSearchParams(search);
  const room = (params.get("room") ?? "").trim();
  if (room === "") return null;

  const token = params.get(ROOM_ACCESS_PARAM) ?? "";
  // The room refuses a level that disagrees with its token, so anything but the
  // one read-only value is the read-write default - an older link carries no level.
  const level: NdmspcRoomAccessLevel = params.get(ROOM_LEVEL_PARAM) === "ro" ? "ro" : "rw";
  return { room, token, level: token === "" ? null : level };
}

function rememberRoomLink(link: NdmspcRoomLinkValue): void {
  try {
    sessionStorage.setItem(LINK_KEY, JSON.stringify(link));
  } catch {
    // Storage unavailable: the link simply does not survive a redirect.
  }
}

function readRememberedRoomLink(): NdmspcRoomLinkValue | null {
  try {
    const raw = sessionStorage.getItem(LINK_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { room, token, level } = parsed as Record<string, unknown>;
    if (typeof room !== "string" || room === "") return null;
    return {
      room,
      token: typeof token === "string" ? token : "",
      level: level === "ro" || level === "rw" ? level : null,
    };
  } catch {
    return null;
  }
}

function clearRememberedRoomLink(): void {
  try {
    sessionStorage.removeItem(LINK_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Drops the link's parameters from the address bar, so leaving a room leaves no token. */
function stripRoomLink(): void {
  const location = globalThis.location;
  const history = globalThis.history;
  if (location === undefined || history === undefined) return;
  try {
    const url = new URL(location.href);
    for (const key of ["room", ROOM_ACCESS_PARAM, ROOM_LEVEL_PARAM]) {
      url.searchParams.delete(key);
    }
    history.replaceState(history.state, "", url.toString());
  } catch {
    // A URL that cannot be parsed is left as it is.
  }
}

export default function NdmspcRoomLink({
  children,
  enabled = true,
  baseUrl = "",
  auth,
  authService,
  toolsView,
  title,
  className,
}: NdmspcRoomLinkProps) {
  // Read once: a provider redirect reloads the page, and the stashed link is what
  // brings the room back when the redirect dropped the query.
  const [link, setLink] = useState<NdmspcRoomLinkValue | null>(() =>
    enabled ? resolveRoomLink() : null,
  );

  // Keep the link, so a redirect that drops the query still comes back to the room.
  useEffect(() => {
    if (link !== null) rememberRoomLink(link);
  }, [link]);

  if (link === null) return <>{children}</>;

  // Leaving clears the link so a later load shows the app rather than re-entering.
  const exit = () => {
    clearRememberedRoomLink();
    stripRoomLink();
    setLink(null);
  };

  // The level is a label, not a switch: a link carries one token, so there is no
  // other to move to - and no way to change the level on the way in.
  const room = (
    <NdmspcRoom
      apiUrl={roomServingUrl(baseUrl, link.room, link.token)}
      accessLevel={link.level ?? undefined}
      title={title ?? link.room}
      toolsView={toolsView}
      showUrl={false}
      onExit={exit}
      className={className}
    />
  );

  // A build with no sign-in method has nothing to gate with: the room is entered as the anonymous
  // caller the router accepts, exactly as the room list enters one.
  if (!auth && !authService) return room;

  return (
    <NdmspcAuthProvider config={auth} service={authService}>
      <NdmspcLogin autoLogin autoLoginKey={`${link.room}:${link.token}`}>
        {room}
      </NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
