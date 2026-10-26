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
 * A room the router no longer routes (closed, or swept after its idle TTL) has no
 * per-room route, so the request falls through to the router's own server and this
 * page loads looking exactly like a live, idle room - and the socket is refused
 * with no reason a browser can read. A **writable** link is therefore checked
 * against the router first (`room/list`): a room it no longer tracks is reported
 * with the chance to re-create it, rather than a room that spins on a socket that
 * will never open. A read-only link has nothing to offer in that state and is
 * entered as before, and a router that cannot be reached - or a deployment that is
 * not a router at all - leaves the room to be entered as it always was.
 *
 * With authentication configured the visitor signs in first: the link is kept in
 * `sessionStorage` because a provider redirect may drop the query (direct OIDC's
 * redirect URI is origin + pathname), and the room is entered once signed in.
 */
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import { Loader2, SearchX } from "lucide-react";

import type { NdmspcAuthService } from "../../auth";
import type { NdmspcAuthConfig } from "../../auth/types";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import { NdmspcRoomClient } from "../../rooms";
import type { NdmspcRoomAccessLevel } from "../../rooms/types";
import { ROOM_ACCESS_PARAM, ROOM_LEVEL_PARAM, roomServingUrl } from "../../rooms/url";
import type { NdmspcToolsView } from "../../tools";
import { messageOf } from "../../tools";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";
import { Button } from "../ui/button";

// The room (and, through it, the pads' ndmvr/jsroot stack) is only entered when a
// room link is actually present, so its code is fetched then rather than with
// every app load.
const NdmspcRoom = lazy(() => import("../NdmspcRoom/NdmspcRoom"));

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
  /**
   * Show the signed-in user in the gate's own header (via `NdmspcLogin`). Defaults to `true`. Set
   * `false` when the host renders its own toolbar, so the user appears in one place rather than two.
   */
  showUserInfo?: boolean;
  className?: string;
}

const LINK_KEY = "ndmspc:room-link";

/**
 * How long the router is given to answer whether it still has the room. Short: it is a local check, and
 * a slow or absent answer must not hold the page - it falls back to entering the room as before.
 */
const LINK_CHECK_TIMEOUT_MS = 5_000;

/**
 * How long `room/open` may take. The create waits for the room to be ready, which starts a pod - the
 * router's own ready timeout is 45s, so this leaves room for a cold start on top of it.
 */
const CREATE_TIMEOUT_MS = 120_000;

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

/**
 * Points the address bar at the token a re-created room minted: the link it was opened with names the
 * old room and is now stale, so a reload has to carry the new one rather than be refused.
 */
function rePointRoomLink(room: string, token: string): void {
  const location = globalThis.location;
  const history = globalThis.history;
  if (location === undefined || history === undefined) return;
  try {
    const url = new URL(location.href);
    url.searchParams.set("room", room);
    if (token === "") url.searchParams.delete(ROOM_ACCESS_PARAM);
    else url.searchParams.set(ROOM_ACCESS_PARAM, token);
    url.searchParams.set(ROOM_LEVEL_PARAM, "rw");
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
  showUserInfo = true,
  className,
}: NdmspcRoomLinkProps) {
  // Read once: a provider redirect reloads the page, and the stashed link is what
  // brings the room back when the redirect dropped the query.
  const [link, setLink] = useState<NdmspcRoomLinkValue | null>(() =>
    enabled ? resolveRoomLink() : null,
  );

  // Only a writable link may re-create a room: a read-only one has nothing to offer for a room that
  // has gone, so it is entered as before and the check is skipped for it.
  const writable = link !== null && link.level !== "ro";
  const roomId = link?.room ?? "";

  // Whether the room the link names is still one the router tracks. Decided once per room id, so
  // re-pointing the link at a fresh token (just after creating the room) does not re-check it.
  const [state, setState] = useState<"checking" | "present" | "missing">("checking");
  useEffect(() => {
    if (roomId === "" || !writable) return;
    let cancelled = false;
    const client = new NdmspcRoomClient({ baseUrl, timeoutMs: LINK_CHECK_TIMEOUT_MS });
    void client
      .list()
      .then((list) => {
        if (cancelled) return;
        setState(list.rooms.some((one) => one.room === roomId) ? "present" : "missing");
      })
      .catch(() => {
        // A router that cannot be reached, or a deployment that is not a router (the room's own MCP
        // has no `room_list`): enter the room as it always was rather than block a working link.
        if (!cancelled) setState("present");
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, writable, baseUrl]);

  // Keep the link, so a redirect that drops the query still comes back to the room.
  useEffect(() => {
    if (link !== null) rememberRoomLink(link);
  }, [link]);

  // Re-create a room the link names but the router no longer has. The room is started fresh - its old
  // files and session are gone - and the link is re-pointed at the token the new room minted.
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const create = (room: string) => {
    setCreating(true);
    setCreateError("");
    const client = new NdmspcRoomClient({ baseUrl, timeoutMs: CREATE_TIMEOUT_MS });
    void client
      // Wait for the room to be ready: entering while it is still starting would fall through the
      // router (its route is not there yet) and land the visitor in the router's own server.
      .open(room, { wait: true })
      .then((opened) => {
        const token = opened.access?.rw ?? "";
        setLink({ room, token, level: token === "" ? null : "rw" });
        rePointRoomLink(room, token);
        setState("present");
      })
      .catch((error: unknown) => setCreateError(messageOf(error)))
      .finally(() => setCreating(false));
  };

  if (link === null) return <>{children}</>;

  // Leaving clears the link so a later load shows the app rather than re-entering.
  const exit = () => {
    clearRememberedRoomLink();
    stripRoomLink();
    setLink(null);
  };

  const room = (
    <Suspense fallback={<CheckingRoom room={link.room} />}>
      <NdmspcRoom
        apiUrl={roomServingUrl(baseUrl, link.room, link.token)}
        accessLevel={link.level ?? undefined}
        title={title ?? link.room}
        toolsView={toolsView}
        showUrl={false}
        onExit={exit}
        className={className}
      />
    </Suspense>
  );

  // A writable link whose room the router no longer has: say so, and offer to create it. Everything
  // else - a live room, or any read-only link - is entered as before.
  const content =
    !writable || state === "present" ? (
      room
    ) : state === "missing" ? (
      <GoneRoom
        room={link.room}
        creating={creating}
        error={createError}
        onCreate={() => create(link.room)}
        onBack={exit}
      />
    ) : (
      <CheckingRoom room={link.room} />
    );

  // A build with no sign-in method has nothing to gate with: the room is entered as the anonymous
  // caller the router accepts, exactly as the room list enters one.
  if (!auth && !authService) return content;

  return (
    <NdmspcAuthProvider config={auth} service={authService}>
      <NdmspcLogin
        autoLogin
        autoLoginKey={`${link.room}:${link.token}`}
        showUserInfo={showUserInfo}
      >
        {content}
      </NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

/** The brief wait while the router is asked whether it still has the room. */
function CheckingRoom({ room }: { room: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-6 text-xs text-muted-foreground">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      Opening room “{room}”…
    </div>
  );
}

/** A link whose room the router no longer has: what happened, and the choice to re-create it. */
function GoneRoom({
  room,
  creating,
  error,
  onCreate,
  onBack,
}: {
  room: string;
  creating: boolean;
  error: string;
  onCreate: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex h-full w-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 text-center shadow-sm">
        <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 text-sm font-semibold text-foreground">Room “{room}” doesn’t exist</h2>
        <p className="mt-1.5 text-xs text-muted-foreground">
          It may have been closed, or swept after sitting idle. Creating it starts a fresh room —
          its previous files and session are gone.
        </p>
        {error !== "" ? <p className="mt-2 text-[11px] text-destructive">{error}</p> : null}
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button onClick={onCreate} disabled={creating}>
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Create room
          </Button>
          <Button variant="outline" onClick={onBack}>
            Back
          </Button>
        </div>
      </div>
    </div>
  );
}
