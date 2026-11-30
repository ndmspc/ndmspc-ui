/**
 * NDMSPC UI — `NdmspcRoom`.
 *
 * A single NDMSPC room: point it at a room's `/api` URL and it opens the
 * websocket, reports the connection, lists the room's MCP tools and lets the
 * user pick one and invoke it (over the websocket). Incoming websocket messages
 * are dispatched through a handler registry — the generic ones (welcome,
 * heartbeat, clients) are built in, and a tool that needs its own handling
 * contributes a handler through `handlers`.
 *
 * The room's body is one of three: `NdmspcExplorer` (the analysis — the default),
 * `NdmspcGroupTools` (grouped by name prefix) or `NdmspcMcpTools` (a flat list) — see `toolsView`.
 * All are handed this room's session, so the panel and the toolbar read one connection.
 *
 * The room's name opens the router's own account of it (`RoomStatusPanel`) — whose it is, its
 * revision and size, when it was last touched — the same fields the room list shows for a room. A
 * room whose `/api` URL names no id (`?room=`) has nothing to ask the router about, so there the name
 * is only a name.
 *
 * It can be mounted on its own (`<NdmspcRoom apiUrl="…" />`) or inside
 * `NdmspcAuthProvider`, where the bearer token is supplied automatically.
 */
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  ArrowUpCircle,
  Loader2,
  PenLine,
  Plug,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Copy,
  Database,
  Download,
  Trash2,
  Unplug,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { endAllActivity } from "../../activity";
import { clearRoomBusy } from "../../room/busy";
import { toolNameOf } from "../../explorer/actions";
import {
  bindCombinationState,
  dropStaleSessions,
  getCombinationState,
  saveCombinationState,
  setFocus,
  subscribeCombinationState,
} from "../../explorer/state";
import type { NdmspcRoomView } from "../../explorer/state";
import { getAutoSave } from "../../explorer/autosave";
import { notify } from "../../notifications";
import { controlToolName, groupTools, messageOf } from "../../tools";
import { clearTourContext, countDraw, openHelp, setTourContext, startToolTour } from "../../tour";
import { useNdmspcRoom } from "../../react/useNdmspcRoom";
import { useRoomLifecycle } from "../../react/useRoomLifecycle";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import { useAttentionPulse } from "../../react/useAttentionPulse";
import { MAX_RECONNECT_ATTEMPTS, roomApiPath, roomIdOf, roomRouterBaseOf } from "../../room";
import type { NdmspcMessageHandler, NdmspcRoomFile, NdmspcWsPhase } from "../../room";
import type { NdmspcRoomAccess, NdmspcRoomAccessLevel } from "../../rooms/types";
import { roomUrlWithToken } from "../../rooms/url";
import { NdmspcRoomClient } from "../../rooms/NdmspcRoomClient";
import { ROOM_GONE_EVENT } from "../../rooms/lifecycle";
import { cn } from "../../utils";
import { rememberedSignIn } from "../NdmspcLogin/remember";
import { formatAge, formatClock } from "../NdmspcRooms/format";
import NdmspcRoomPane from "../NdmspcTools/NdmspcRoomPane";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../ui/menu";
import RoomInfoPanel from "./RoomInfoPanel";
import RoomMenu from "./RoomMenu";
import RoomMessageLog, { type NdmspcServerLogSlice } from "./RoomMessageLog";
import RoomSettingsDialog from "./RoomSettingsDialog";
import RoomStatusPanel from "./RoomStatusPanel";

/** Default `/api` endpoint, matching `ndmspc-server`'s own default port. */
export const NDMSPC_ROOM_DEFAULT_API_URL = "http://localhost:8080/api";

/** How long the Connect button keeps its rings: enough to be noticed, then the button settles. */
const CONNECT_PULSE_MS = 5000;

export interface NdmspcRoomProps {
  /** Room API base URL, e.g. `http://localhost:8080/api`. */
  apiUrl?: string;
  /** Explicit websocket URL; derived from `apiUrl` when omitted. */
  wsUrl?: string;
  /** Room id (`?room=<id>`), for a server fronted by the room router. */
  room?: string;
  /** Room access token (`?token=<hex>`), for a room that enforces one. */
  token?: string;
  /** Supplies the `Authorization` header; defaults to the auth context. */
  getAuthHeaders?: () => Record<string, string>;
  /** Extra websocket message handlers, tried before the built-in ones. */
  handlers?: NdmspcMessageHandler[];
  /**
   * The view a browser that has no saved state starts in: `"explorer"` (`NdmspcExplorer`, the
   * analysis — the default), `"group"` (`NdmspcGroupTools`, the shown group's own list) or `"mcp"`
   * (`NdmspcMcpTools`, one flat list of every tool). The pane's own selector switches freely between
   * the three, and a room the browser has visited before starts in the view it was left in.
   */
  toolsView?: NdmspcRoomView;
  /**
   * Whether to open the websocket as soon as the room is rendered. Defaults to
   * `true`; `false` leaves the first connect to the user's `Connect`, which the
   * URL field stays editable until.
   */
  autoConnect?: boolean;
  /**
   * The level the room was entered at, when it came from the room list: `"rw"`
   * (read-write) or `"ro"` (read-only). Shown beside the title. Omitted for a
   * room that enforces nothing, which has no levels to tell apart.
   */
  accessLevel?: NdmspcRoomAccessLevel;
  /**
   * Both tokens that open the room, when it enforces access. Given them, the room
   * switches levels from its toolbar — reopening itself with the other token, and
   * reconnecting if it was connected. Without them, `accessLevel` is only a label.
   * Defaults to `"rw"` when no `accessLevel` says where to start.
   */
  access?: NdmspcRoomAccess;
  /**
   * Whether to show the `/api` URL field. Defaults to `true`. A caller that has
   * already chosen the room — the room list hands over its id, name and level —
   * turns it off: there is nothing left to point anywhere, and the field would
   * only offer to connect somewhere else.
   */
  showUrl?: boolean;
  /**
   * The image the room runs, whole, when whoever entered it knew (see `NdmspcRoomEntry.image`). The info
   * panel names the version from it — what the room reports about itself is the ndmspc build, not the
   * image it was rolled onto — and shows the whole reference on hover.
   */
  image?: string;
  /**
   * Returns to wherever the room was entered from (e.g. the room list). When
   * given, a "Back" button is shown in the toolbar.
   */
  onExit?: () => void;
  /** Heading shown in the toolbar. Defaults to `"Room"`. */
  title?: string;
  /**
   * How long a tool call may take before it is reported as unanswered, in milliseconds. Defaults to
   * five minutes: a reshape over a real tree is measured in minutes, not seconds.
   */
  timeoutMs?: number;
  /** How many server log lines the Logs dialog shows. Defaults to 100. */
  logLines?: number;
  /** How many websocket messages the Logs dialog keeps. Defaults to 100. */
  maxMessages?: number;
  className?: string;
}

/**
 * A value remembered under a key, or "" when there is none — or when there is no storage to ask (a
 * private window, or a browser refusing it).
 *
 * Module-level rather than written inline, because the React Compiler cannot compile a conditional (or
 * an optional chain) inside a `try`, and a storage read is exactly that shape. Keeping the `try` to a
 * bare call and the branch outside it is what the pad view's own helpers do.
 */
function readStored(key: string): string {
  if (key === "") return "";
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(key);
  } catch {
    value = null;
  }
  return value ?? "";
}

/** Remember a value under a key, when there is a key and somewhere to keep it. */
function writeStored(key: string, value: string): void {
  if (key === "") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (a private window): the choice simply is not remembered.
  }
}

/** A name to suggest when the room already holds the file: `a.root` -> `a-1.root`. */
function suggestUploadName(raw: string): string {
  const base = raw.replace(/.*[\\/]/, "");
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? `${base}-1` : `${base.slice(0, dot)}-1${base.slice(dot)}`;
}

/** A compact byte size for the upload confirmation. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

/** A transfer's percentage, 0..100 (0 while the total is not yet known). */
function percentOf(progress: { loaded: number; total: number }): number {
  return progress.total > 0
    ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
    : 0;
}

/** A transfer's bytes against its total, with the percentage ("12.3 MiB / 45.6 MiB · 27%"). */
function transferLabel(progress: { loaded: number; total: number }): string {
  if (progress.total <= 0) return `${formatBytes(progress.loaded)} · 0%`;
  return `${formatBytes(progress.loaded)} / ${formatBytes(progress.total)} · ${percentOf(progress)}%`;
}

/** The Storage table's sortable columns. */
type NdmspcRoomSortKey = "name" | "size" | "modified";

/**
 * A Storage table header cell that sorts by its column. The arrow says the column is sortable, and
 * which way it is read; a click toggles the direction, or starts a fresh column in its natural one.
 */
function FileSortHeader({
  label,
  column,
  align = "left",
  widthClass = "",
  sort,
  onSort,
}: {
  label: string;
  column: NdmspcRoomSortKey;
  align?: "left" | "right";
  widthClass?: string;
  sort: { key: NdmspcRoomSortKey; dir: "asc" | "desc" };
  onSort: (key: NdmspcRoomSortKey) => void;
}) {
  const active = sort.key === column;
  return (
    <th className={cn("px-2 py-1", widthClass)}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "inline-flex w-full items-center gap-1 font-medium uppercase tracking-wide transition-colors hover:text-foreground",
          align === "right" && "justify-end",
          active ? "text-foreground" : "text-muted-foreground",
        )}
        title={`Sort by ${label.toLowerCase()}`}
      >
        {label}
        {active ? (
          sort.dir === "asc" ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  );
}

/** Copies text to the clipboard, answering whether it was written (a refused one reports `false`). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Copies a file's path, and **says so**: the button gives no other sign that anything happened. */
function copyPath(path: string): void {
  void copyText(path).then((copied) =>
    notify(
      copied
        ? { level: "success", title: "Path copied", description: path }
        : { level: "error", title: "Could not copy the path", description: path },
    ),
  );
}

export default function NdmspcRoom({
  apiUrl = NDMSPC_ROOM_DEFAULT_API_URL,
  wsUrl,
  room,
  token,
  getAuthHeaders,
  handlers,
  toolsView = "explorer",
  autoConnect = true,
  accessLevel,
  access,
  showUrl = true,
  onExit,
  image,
  title = "Room",
  timeoutMs,
  logLines = 100,
  maxMessages = 100,
  className,
}: NdmspcRoomProps) {
  const auth = useOptionalNdmspcAuth();
  const bearerToken = auth?.token ?? null;
  const authHeaders = getAuthHeaders ?? auth?.getAuthHeaders;
  /**
   * Sign in again, with the provider last used when it is still configured.
   *
   * A token that expires while working is the common case, and the viewer's only answer to it is to sign
   * in — so this goes straight to that rather than asking which provider a second time (the sign-in card
   * remembers the choice; see `NdmspcLogin/remember`).
   */
  const signInAgain = (): void => {
    if (auth === null || auth.options.length === 0) return;
    const remembered = rememberedSignIn();
    void auth.login(remembered !== "" && auth.hasProvider(remembered) ? remembered : undefined);
  };
  const onSignIn = auth !== null && auth.options.length > 0 ? signInAgain : undefined;
  const [draftUrl, setDraftUrl] = useState(apiUrl);
  const [activeUrl, setActiveUrl] = useState(apiUrl);
  /** Which floating window is open; they share one overlay and never stack. */
  const [panel, setPanel] = useState<"none" | "info" | "status" | "logs">("none");
  /** Set once the room was changed from its own info panel: the cluster is rolling it, and the page
   *  the user is on is the one it was serving before. */
  const [roomUpdated, setRoomUpdated] = useState(false);
  /** Whether the room's own settings are showing: what it is, and what this view talks to. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /**
   * Why the router says this room cannot be started right now, when it does. A socket that never
   * opens is otherwise indistinguishable from a room that was deleted; this is what tells them apart
   * (the router probes it, see `room/status`'s `wakeable`/`wakeError`).
   */
  const [startBlocked, setStartBlocked] = useState("");
  /**
   * The connection failures the user has already dismissed, by key - so a later, different failure
   * opens the dialog again while a dismissed one does not keep coming back. A key rather than a boolean
   * because a blocked room's reason and a bare timeout are different failures.
   */
  const [dismissedConnectFailures, setDismissedConnectFailures] = useState<string[]>([]);
  /**
   * Whether the socket should be open: the initial `autoConnect`, plus every time
   * the user asks for one. A URL applied while connected carries the wish into
   * the rebuilt session, so it reconnects instead of sitting idle.
   */
  const [wantConnected, setWantConnected] = useState(autoConnect);
  /**
   * Whether this client follows the room's live updates (the Sync checkbox, on by default). Off freezes
   * its views where they are and blocks its actions; on re-syncs to the room's latest. Per client.
   */
  const [sync, setSyncOn] = useState(true);
  const changeSync = (on: boolean) => {
    setSyncOn(on);
    room$.setSync(on);
  };
  /** The level the session is at; it only moves when both tokens are known. */
  const [level, setLevel] = useState<NdmspcRoomAccessLevel>(accessLevel ?? "rw");
  // The level the link itself was entered at. A guest of the deployment (an authenticated user the
  // server does not list as an owner) is read-only as well, but that is only known once the room has
  // answered - see `readOnly` below.
  const linkReadOnly = level === "ro";
  /**
   * What the router knows this room by: the id its `?room=` names. "" for a bare `/api` URL, which is
   * a room nobody can ask the router about.
   */
  const roomId = room !== undefined && room !== "" ? room : roomIdOf(activeUrl);
  /**
   * The tool group the room is looking at: one per room, shared by the tools panel and the Explorer,
   * so switching bodies keeps the same pipeline in front of you. Remembered under the room's own key,
   * beside the pads' grid, so a reload starts where it left off; a bare `/api` URL has no id to file
   * under. It sits after `roomId` because the key is built from it.
   */
  const groupKey = roomId === "" ? "" : `ndmspc.group.${roomId}`;
  // The last group this browser picked. The room's own (the server's) wins once it is known, so a
  // switch is shared; this stands in before that, and where there is no room id to file one under.
  const [storedGroup, setStoredGroup] = useState<string>(() => readStored(groupKey));
  /** The base its `/api` sits under — what the router is asked *about* the room through. */
  const routerBase = useMemo(() => roomRouterBaseOf(activeUrl), [activeUrl]);
  /**
   * The identity to assert to the router, so it answers with this user's rooms: the signed-in user's
   * name, and their email beside it when it is a different one. Both, because an admin list may be
   * written in either - the router believes a verified identity over any assertion anyway.
   */
  const owner = (auth?.profile?.username ?? "").trim();
  const ownerEmail =
    auth?.profile?.email !== undefined && auth.profile.email !== owner ? auth.profile.email : "";

  // Count the drawings the room sends (the generic `pad` envelope), so a tour step that named an object
  // can move on to the pads the moment it is drawn rather than waiting for the user to press Next.
  const drawHandler = useMemo<NdmspcMessageHandler>(
    () => ({
      name: "tour-count-draws",
      observe: true,
      match: (frame) => {
        const payload: unknown = frame.payload;
        return typeof payload === "object" && payload !== null && "pad" in payload;
      },
      handle: () => countDraw(),
    }),
    [],
  );
  const sessionHandlers = useMemo(
    () => [...(handlers ?? []), drawHandler],
    [handlers, drawHandler],
  );

  const room$ = useNdmspcRoom({
    apiUrl: activeUrl,
    autoConnect: wantConnected,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
    readOnly: linkReadOnly,
    wsUrl,
    room,
    token,
    bearerToken,
    getAuthHeaders: authHeaders,
    handlers: sessionHandlers,
    maxLogEntries: maxMessages,
  });

  // Read-only if the link says so, or if the server's role for this caller is a guest. A guest entering
  // a room from the rooms list (which always enters read-write) still gets the read-only experience.
  const readOnly = linkReadOnly || room$.role === "guest";

  const { connected, messages } = room$;

  /**
   * The tool group the room is looking at. The server's wins, so a switch is shared: the client tells
   * the server (the `group` action), which broadcasts it, and every view — including one that joins
   * later — is shown the same pipeline. The last group this browser picked stands in before the server
   * has said, and where there is no room id to file one under.
   */
  const group = room$.group !== "" ? room$.group : storedGroup;
  const changeGroup = (name: string) => {
    setStoredGroup(name);
    writeStored(groupKey, name);
    // The tool the room moves to has its macro loaded while the user is on the new group, rather
    // than inside their first Run there. The group's first tool is the one the pane will show.
    const first = groupTools(room$.tools)
      .find((one) => one.name === name)
      ?.tools.at(0);
    if (first !== undefined) void room$.warm(first.tool.name);
    // Tell the room, so the others follow rather than staying on the group they had.
    void room$
      .invoke(controlToolName(room$.tools, "group"), { method: "PATCH", group: name })
      .catch(() => {});
  };
  const changeSession = (id: string) => {
    // The server holds it, so every client - including one that joins later - follows the same
    // session, and the combination tree's active path moves with it (the `session` action broadcasts
    // both).
    void room$
      .invoke(controlToolName(room$.tools, "session"), { method: "PATCH", session: id })
      .catch(() => {});
  };
  // Publish what the tutorial needs to know about the open room: whether it is open, which one it is,
  // the group in front of it, the tools it advertises, its live form defaults and the combination it
  // has built. The Help panel reads this to build its tool reference, and a hands-on tour runs against
  // it. Cleared when the room goes away.
  const tourConnected = room$.connected;
  const tourTools = room$.tools;
  // The group the pane is showing: the room's own, or the first group the tools offer (the pane falls
  // back to the first) — so a tour asking for a group the room already shows counts as satisfied.
  const tourGroup = group !== "" ? group : (groupTools(tourTools)[0]?.name ?? "");
  const tourWorkspaces = room$.workspaces;
  const tourCombinations = room$.combinations;
  const tourSession = room$.activeSession;
  // A stable value (not a fresh array each render) so publishing it does not re-run the effect.
  const tourSessionGroups = room$.sessions.map((one) => one.group).join(",");
  useEffect(() => {
    setTourContext({
      connected: tourConnected,
      roomId,
      group: tourGroup,
      tools: tourTools,
      workspaces: tourWorkspaces,
      combinations: tourCombinations,
      session: tourSession,
      sessionGroups: tourSessionGroups === "" ? [] : tourSessionGroups.split(","),
      // A tour runs things, and a read-only link may not: no tour is offered in one (see the panel).
      readOnly,
    });
  }, [
    tourConnected,
    roomId,
    tourGroup,
    tourTools,
    tourWorkspaces,
    tourCombinations,
    tourSession,
    tourSessionGroups,
    readOnly,
  ]);
  useEffect(() => () => clearTourContext(), []);

  // Bind the Analysis working state to this room: the first time a room is seen its saved state is loaded,
  // and a change of room resets it to that room's own — so one room's picks and drafts are never read under
  // another, and a focus a tour left is dropped with it. A read-only link binds **following only**: it takes
  // no branch of its own, so its pane tracks the room's active step instead of a pick that stopped moving.
  useEffect(() => {
    bindCombinationState(roomId, readOnly, toolsView);
  }, [roomId, readOnly, toolsView]);

  // Whether the deployment has a newer image than this room runs, and whether the room will move to it by
  // itself: read from the router while the room is open, because the room cannot say it - what it reports
  // about itself is its build, not the image it was rolled onto. An icon in the toolbar says so, jumping
  // to be noticed: `follow` is the room's own answer (see `room/list`'s `autoUpdate`), so a locked room
  // says "an update is waiting and it is yours to make" rather than "this will move on its own".
  const [update, setUpdate] = useState<{
    follow: boolean;
    /** The image the deployment is on, whole: what the dialog names as the version this room would move to. */
    to?: string;
    busy?: boolean;
    error?: string;
  } | null>(null);
  /**
   * Whether the update's confirmation is showing, asked for by pressing the toolbar mark.
   *
   * The room does not raise it by itself: "a newer version is available" is the **rooms view's** question to
   * ask at its Enter button, where the choice is made by somebody who can still decide not to go in (see
   * `NdmspcRooms`). Inside the room the mark is a nudge, and this is the confirmation of pressing it.
   */
  const [updateAsked, setUpdateAsked] = useState(false);
  useEffect(() => {
    const id = roomIdOf(activeUrl);
    const base = roomRouterBaseOf(activeUrl);
    if (id === "" || base === "") return;
    let cancelled = false;
    const client = new NdmspcRoomClient({
      baseUrl: base,
      ...(authHeaders === undefined ? {} : { getAuthHeaders: authHeaders }),
    });
    void client
      .list()
      .then((answer) => {
        if (cancelled) return;
        const room = answer.rooms.find((one) => one.room === id);
        const runs = room?.image;
        const target = answer.currentImage;
        // Behind means the images differ, whole - the same comparison the entry path makes, since a tag can
        // be moved onto another image. Only a room that was not read at all is left unmarked.
        const behind =
          runs !== undefined &&
          runs !== "" &&
          target !== undefined &&
          target !== "" &&
          runs !== target;
        setUpdate(behind ? { follow: room?.autoUpdate === true, to: target } : null);
      })
      .catch(() => {
        // A router that cannot be read says nothing about an update, which is where the icon stays.
        if (!cancelled) setUpdate(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeUrl, authHeaders]);

  /**
   * Roll this room onto the deployment's image, asked for from the toolbar's update mark.
   *
   * `force`, because the person pressing it is in the room: the whole point of the mark is that they want
   * this revision replaced under them. `wait`, so the reload that follows lands on the new revision rather
   * than on the old one Knative is still serving - without it the page would come back on the version it
   * was already showing and the update would look like it had done nothing.
   */
  const updateRoom = (): void => {
    // A read-only link may not roll the room, whatever asks it to: the mark is not offered on one, and this
    // is the same refusal one layer in, so no path through this component can reach the router's upgrade.
    // The boundary itself is the router's (see the note on `room/upgrade`): this only keeps an honest
    // client from asking for what it is not entitled to.
    if (readOnly) return;
    const id = roomIdOf(activeUrl);
    const base = roomRouterBaseOf(activeUrl);
    if (id === "" || base === "") return;
    // The rest of the reading is kept: setting `busy` must not drop the image the dialog is naming, or the
    // line a viewer is watching would turn into "a newer image" the moment the roll starts.
    setUpdate((current) => (current === null ? null : { ...current, busy: true }));
    const client = new NdmspcRoomClient({
      baseUrl: base,
      ...(authHeaders === undefined ? {} : { getAuthHeaders: authHeaders }),
    });
    void client
      .upgrade(id, { force: true, wait: true, token: linkTokenOf(activeUrl) })
      .then(() => {
        // The room is serving the new revision now, so this page is the old one: reload to it. The wait is
        // what makes that safe to do at once.
        window.location.reload();
      })
      .catch((reason: unknown) => {
        const message = reason instanceof Error ? reason.message : "the router refused it";
        setUpdate((current) =>
          current === null ? null : { ...current, busy: false, error: message },
        );
      });
  };

  // A live connection, or one being established: the toolbar shows `Disconnect`
  // and the URL field is locked, so it can only be changed once disconnected.
  const connectionActive =
    connected || room$.phase === "connecting" || room$.phase === "authenticating";
  // The disconnected Connect button draws the eye for a few seconds — a nudge, not a state: a room
  // left disconnected must not keep flashing.
  const connectPulse = useAttentionPulse(!connectionActive, CONNECT_PULSE_MS);

  // What the room is *doing*: the count of actions it has in flight, which it publishes with every
  // heartbeat. A viewer who did not start the work — a read-only link above all — otherwise cannot
  // tell a room that is busy from one that is idle.
  const busyActions = Number(room$.heartbeat?.["busyActions"] ?? 0);

  /**
   * The room saying it is being replaced (`ndmspc/reload`): the router tells the revision on its way out
   * and names the image taking over, or an owner presses **Reload all** and names nothing in particular.
   * The room passes either to everyone connected, so they move to what it is serving now rather than
   * sitting on a page whose chunks it may no longer have.
   *
   * Acted on once per *value*: a reload that found the same signal again would loop, so it is the change
   * that counts rather than the content - which is why the manual signal carries a value of its own. A
   * client that misses it needs nothing: its socket drops when the revision goes, which is the same news,
   * less politely.
   */
  const reloadedOn = room$.heartbeat?.["reload"];
  // Remembered in a ref rather than state: this is not something the view renders, and setting state from
  // an effect would mean a second render for a page that is about to be replaced anyway.
  const reloadedFor = useRef("");
  useEffect(() => {
    if (typeof reloadedOn !== "string" || reloadedOn === "" || reloadedOn === reloadedFor.current)
      return;
    reloadedFor.current = reloadedOn;
    // The page is served no-cache and its assets are content-hashed, so a reload is what picks the new
    // revision up (the same reason the app's own "a newer version was deployed" notice offers one).
    window.location.reload();
  }, [reloadedOn]);

  const applyUrl = () => {
    const next = draftUrl.trim();
    setWantConnected(true);
    if (next === activeUrl) room$.connect();
    else setActiveUrl(next);
  };

  const disconnect = () => {
    setWantConnected(false);
    room$.disconnect();
  };

  /**
   * Ask for the room again after the automatic reconnect gave up.
   *
   * A fresh attempt, not a continuation: `connect` starts the retry budget over, so this either brings
   * the room back or runs the schedule once more before saying so again.
   */
  const reconnect = () => {
    setWantConnected(true);
    room$.connect();
  };

  /**
   * A socket that cannot open leaves an empty room behind a "reconnecting" chip. The router's wake
   * probe already knows when the room cannot be started (no capacity, or a refused pod), and the socket
   * gives up after its retry budget; either is said in a dialog with the way back, rather than leaving
   * the user staring at an empty page with no way out.
   */
  const connectFailure = connected
    ? ""
    : room$.reconnectExhausted
      ? "exhausted"
      : startBlocked !== ""
        ? `blocked:${startBlocked}`
        : "";
  const connectFailed = connectFailure !== "" && !dismissedConnectFailures.includes(connectFailure);
  /**
   * Close the dialog: the user has read it.
   *
   * Every failure the room could report **now** is recorded, not only the one on screen. Dismissing
   * `exhausted` disconnects the socket, and that clears the socket's own flag — so the router's reason
   * (`blocked:…`) is what the next render derives. Recording only the first key is what made the ✕ look
   * dead: the dialog closed and came straight back under the other key.
   *
   * Also stops *wanting* the connection. A session left wanting reconnects on its own, fails again, and
   * puts the dialog back — which is the second way a close did not stick.
   */
  const dismissConnectFailure = () => {
    const keys = ["exhausted", ...(startBlocked !== "" ? [`blocked:${startBlocked}`] : [])];
    if (connectFailure !== "") keys.push(connectFailure);
    setDismissedConnectFailures((seen) => [...new Set([...seen, ...keys])]);
    setWantConnected(false);
  };
  /**
   * Ask again: a fresh start for the dialog as well as the socket, so a reason that was dismissed is
   * asked about once more. What the room says this time decides what is shown next.
   */
  const retryConnection = () => {
    setDismissedConnectFailures([]);
    setStartBlocked("");
    reconnect();
  };
  /**
   * The "Room · opening…" wait is a global activity and paints above this dialog, and the socket can
   * stay in `connecting` for as long as the activator holds the request. Once the failure is known,
   * stop waiting: the dialog is the answer, and Try again starts a fresh connection.
   *
   * Only the *first* time a given failure is shown: dismissing the dialog calls `disconnect()`, which
   * moves the socket to `idle` — and that clears the socket's `reconnectExhausted`, which would make
   * `connectFailed` true again on the next render and put the dialog straight back. The dismissed key
   * is what makes the close stick, so the effect must not run once that has happened.
   */
  const stoppedWaiting = useRef(false);
  useEffect(() => {
    if (!connectFailed) {
      stoppedWaiting.current = false;
      return;
    }
    if (stoppedWaiting.current) return;
    // The user has just asked for a connection (Try again / Reconnect): that attempt is what is running
    // now, and disconnecting it here would be the answer to a question nobody asked any more. The effect
    // fires once per failure anyway (`stoppedWaiting`), and a new failure opens a new one when it happens.
    if (room$.reconnecting) return;
    stoppedWaiting.current = true;
    // Only a socket still waiting on the activator needs stopping here. An exhausted one is already
    // idle, and disconnecting it would clear `reconnectExhausted` — closing the dialog under the user
    // and leaving Base UI's closed popup on screen, which is what made Close look dead.
    if (room$.phase === "connecting" || room$.phase === "authenticating") room$.disconnect();
  }, [connectFailed, room$]);

  /**
   * The room's recent server log lines, read from its own `/api` (not the websocket: polling must not
   * register an activity). The room keeps the last lines in memory, so this works without a log file.
   */
  const loadServerLogs = useCallback(
    async (after: number): Promise<NdmspcServerLogSlice> => {
      const url = roomApiPath(activeUrl, `ndmspc/logs?limit=${logLines}&after=${after}`);
      if (url === "") throw new Error("This room has no API endpoint to read logs from.");
      const response = await fetch(url, {
        headers: authHeaders?.() ?? {},
        credentials: "same-origin",
      });
      const body = (await response.json()) as {
        result?: string;
        error?: string;
        payload?: { lines?: unknown; last?: unknown; reset?: unknown };
      };
      if (!response.ok || body.result === "failure") {
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const lines = body.payload?.lines;
      return {
        lines: Array.isArray(lines)
          ? lines.filter((line): line is string => typeof line === "string")
          : [],
        last: typeof body.payload?.last === "number" ? body.payload.last : after,
        reset: body.payload?.reset === true,
      };
    },
    [activeUrl, authHeaders, logLines],
  );

  /** Forgets the room's in-memory log lines, returning the cursor to continue from. */
  const clearServerLogs = useCallback(async (): Promise<number> => {
    const url = roomApiPath(activeUrl, "ndmspc/logs");
    if (url === "") throw new Error("This room has no API endpoint to clear logs on.");
    const response = await fetch(url, {
      method: "DELETE",
      headers: authHeaders?.() ?? {},
      credentials: "same-origin",
    });
    const body = (await response.json()) as {
      result?: string;
      error?: string;
      payload?: { last?: unknown };
    };
    if (!response.ok || body.result === "failure") {
      throw new Error(body.error ?? `HTTP ${response.status}`);
    }
    return typeof body.payload?.last === "number" ? body.payload.last : 0;
  }, [activeUrl, authHeaders]);

  /**
   * Moves the session to the other level: the room is opened with that level's
   * token, so switching is opening it again with the other one. A live connection
   * follows the switch (the session is rebuilt for the new URL) and a parked one
   * stays parked.
   */
  const switchLevel = (next: NdmspcRoomAccessLevel) => {
    if (access === undefined || next === level) return;
    setLevel(next);
    const nextUrl = roomUrlWithToken(activeUrl, access[next]);
    setDraftUrl(nextUrl);
    setActiveUrl(nextUrl);
  };

  /** The room's files, for the Storage dialog: list them, copy a path to pass to a tool. */
  const [filesOpen, setFilesOpen] = useState(false);
  const [files, setFiles] = useState<NdmspcRoomFile[]>([]);
  const [filesUsage, setFilesUsage] = useState({ usedBytes: 0, files: 0 });
  const [filesLimits, setFilesLimits] = useState<{
    maxFileBytes: number;
    maxStorageBytes: number;
  } | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState("");
  const loadFiles = () => {
    setFilesLoading(true);
    setFilesError("");
    void room$
      .files()
      .then((result) => {
        setFiles(result.files);
        setFilesUsage(result.usage);
        setFilesLimits(result.limits);
        setFilesNow(Date.now());
      })
      .catch((error: unknown) => setFilesError(messageOf(error)))
      .finally(() => setFilesLoading(false));
  };
  const openFiles = () => {
    setFilesOpen(true);
    loadFiles();
  };
  /**
   * Copies a file's path and closes Storage with it: the path is what a tool's `file` argument takes,
   * resolved in the room's own working directory — so copying is the whole reason the dialog was opened,
   * and having it there is nothing left to do in here. An upload result showing is closed with it.
   */
  const copyPathAndClose = (path: string) => {
    copyPath(path);
    setUploadResult(null);
    setFilesOpen(false);
  };

  /**
   * The Storage table's sort: which column, and which way. It opens on **Modified, newest first** — the
   * file a room just wrote is what one opens the list for — and a click on a header takes up that column
   * in its own natural reading: Name A→Z, a numeric column largest first. `filesNow` is captured with the
   * list, so the "ago" column and the exact-clock tooltips share one reading.
   */
  const [filesSort, setFilesSort] = useState<{ key: NdmspcRoomSortKey; dir: "asc" | "desc" }>({
    key: "modified",
    dir: "desc",
  });
  const [filesNow, setFilesNow] = useState(() => Date.now());
  const toggleFilesSort = (key: NdmspcRoomSortKey) =>
    setFilesSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );
  const sortedFiles = useMemo(() => {
    const sorted = [...files];
    sorted.sort((left, right) => {
      const order =
        filesSort.key === "name"
          ? left.name.localeCompare(right.name)
          : filesSort.key === "size"
            ? left.size - right.size
            : left.modified - right.modified;
      return filesSort.dir === "asc" ? order : -order;
    });
    return sorted;
  }, [files, filesSort]);

  /** Bringing a file into the room: the name in flight, its progress, the result, and any error. */
  const [uploading, setUploading] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploadProgress, setUploadProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [uploadResult, setUploadResult] = useState<{
    name: string;
    path: string;
    bytes: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const uploadAbortRef = useRef<AbortController | null>(null);
  /** The file whose name the room already holds, awaiting an overwrite-or-rename choice. */
  const [pendingUpload, setPendingUpload] = useState<File | null>(null);
  const [renameTo, setRenameTo] = useState("");
  /** Whether the collision dialog is set to replace the existing file rather than rename. */
  const [overwriteExisting, setOverwriteExisting] = useState(false);

  /**
   * Why a file may not be brought in, against the room's ceilings: a file over the per-file limit, or
   * one that would not fit what the room has left. Returns the reason, or "" when it fits (or the
   * room has not told us its ceilings yet — the server then refuses it, if anything).
   */
  const limitReason = (file: File): string => {
    if (filesLimits === null) return "";
    if (filesLimits.maxFileBytes > 0 && file.size > filesLimits.maxFileBytes) {
      return `${file.name} is ${formatBytes(file.size)}, over the room's per-file limit of ${formatBytes(filesLimits.maxFileBytes)}.`;
    }
    if (
      filesLimits.maxStorageBytes > 0 &&
      filesUsage.usedBytes + file.size > filesLimits.maxStorageBytes
    ) {
      const free = Math.max(0, filesLimits.maxStorageBytes - filesUsage.usedBytes);
      return `The room has ${formatBytes(free)} of storage left and ${file.name} needs ${formatBytes(file.size)}. Delete a file first.`;
    }
    return "";
  };

  const uploadFile = (file: File, options?: { name?: string; force?: boolean }) => {
    const reason = limitReason(file);
    if (reason !== "") {
      setUploadError(reason);
      return;
    }
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploading(true);
    setUploadName((options?.name ?? file.name).replace(/.*[\\/]/, ""));
    setUploadProgress({ loaded: 0, total: file.size });
    setUploadResult(null);
    setUploadError("");
    void room$
      .upload(file, {
        ...options,
        signal: controller.signal,
        onProgress: (loaded, total) => setUploadProgress({ loaded, total }),
      })
      .then((result) => {
        setUploadResult(result);
        // Show it in the Storage list straight away, and refresh the usage it reports.
        loadFiles();
      })
      .catch((error: unknown) => {
        if ((error as Error).name === "UploadNameExistsError") {
          setPendingUpload(file);
          setRenameTo(suggestUploadName(file.name));
          setOverwriteExisting(false);
        } else if ((error as Error).name === "AbortError") {
          setUploadError("Upload cancelled.");
        } else {
          setUploadError(messageOf(error));
        }
      })
      .finally(() => {
        setUploading(false);
        setUploadProgress(null);
        uploadAbortRef.current = null;
      });
  };
  const cancelUpload = () => uploadAbortRef.current?.abort();

  /** Downloading a file out of the room: which one, its bytes, and how to stop it. */
  const [downloading, setDownloading] = useState<{
    name: string;
    loaded: number;
    total: number;
  } | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const downloadFile = (name: string) => {
    if (downloading !== null) return;
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloading({ name, loaded: 0, total: 0 });
    void room$
      .download(name, {
        signal: controller.signal,
        onProgress: (loaded, total) => setDownloading({ name, loaded, total }),
      })
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setFilesError(messageOf(error));
      })
      .finally(() => {
        setDownloading(null);
        downloadAbortRef.current = null;
      });
  };
  const cancelDownload = () => downloadAbortRef.current?.abort();

  /** The file awaiting a delete confirmation. */
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const deleteFile = (name: string) => {
    setPendingDelete(null);
    void room$
      .deleteFile(name)
      .then(() => loadFiles())
      .catch((error: unknown) => setFilesError(messageOf(error)));
  };

  /** The session awaiting a clear confirmation: the id whose open file and steps would be removed. */
  const [pendingClearSession, setPendingClearSession] = useState<string | null>(null);

  /**
   * Clears a session: the same delete the Explorer's session row offers - a DELETE on the session's
   * own root step, which takes the whole branch under it. The root is found in the room's combination
   * tree, whose node carries the action the request is routed to.
   */
  const clearSession = (id: string) => {
    setPendingClearSession(null);
    const root = room$.combinations?.roots.find((one) => one.id === id);
    if (root === undefined) return;
    void room$.invoke(toolNameOf(root.action), { method: "DELETE", path: [id] }).catch(() => {});
  };

  /**
   * The room's light-reset tool, by its control role. An older room image does not publish one, so the
   * "Empty room" item is hidden rather than sent to a name that does not exist.
   */
  const emptyToolName = room$.tools.find((tool) => tool.control === "empty")?.name ?? "";

  /** The room reset awaiting confirmation: it empties everything the room has accumulated. */
  const [pendingReset, setPendingReset] = useState(false);
  /** The light reset awaiting confirmation: sessions and drawings go, the connection stays. */
  const [pendingEmpty, setPendingEmpty] = useState(false);

  /**
   * Resets the room to a freshly started one: the server's `DELETE ndmspc/state` (see `ResetServer`)
   * drops the workspace history, every session's drawings and schema defaults, its objects and names.
   * The reset answers with no broadcast, so the page reloads once it returns rather than keeping the
   * combinations and pads it still holds in memory - that is what "as it would be new" means here.
   */
  const resetRoom = () => {
    setPendingReset(false);
    void room$
      .invoke("ndmspc/state", { method: "DELETE" })
      .then(() => window.location.reload())
      .catch((error: unknown) =>
        notify({
          level: "error",
          title: "Could not reset the room",
          description: messageOf(error),
        }),
      );
  };

  // The room's browser-saved working state. It is written to the browser only by the Save button (and
  // by the dialog below), so leaving with unsaved changes would drop them silently; Back asks first.
  const combination = useSyncExternalStore(
    subscribeCombinationState,
    getCombinationState,
    getCombinationState,
  );
  const [pendingExit, setPendingExit] = useState(false);

  /** Leaves the room, first dropping saved state for sessions the room no longer has. */
  const leaveRoom = () => {
    dropStaleSessions(room$.sessions.map((one) => one.id));
    onExit?.();
  };

  /** Writes the working state to this browser, then leaves. */
  const saveAndLeave = () => {
    dropStaleSessions(room$.sessions.map((one) => one.id));
    saveCombinationState();
    onExit?.();
  };

  /** Back: with auto-save on the work is written as it changes, so it just leaves (flushing anything
   *  not yet settled); off, unsaved work is the dialog's business. */
  const back = () => {
    if (getAutoSave()) saveAndLeave();
    else if (combination.dirty) setPendingExit(true);
    else leaveRoom();
  };

  // --- The room's process died and came back ------------------------------------------------
  // A room is one process. When it is killed - an OOM, most of the time - its socket drops and it
  // returns as a new process, so a changed server start time *while we are connected* is a restart;
  // the router's own account of the room says why (it reads the pod, which the room itself cannot).
  // No polling: the restart is what this reacts to, not a timer.
  const [killed, setKilled] = useState<{ reason: string; message: string } | null>(null);
  /** Set once the session has been forgotten: the banner then asks for the reload, which is the user's. */
  const [freshCleared, setFreshCleared] = useState(false);
  /** Bumped to close the pane's own dialogs (the run dialog), which are local to it. */
  const [paneCloseSignal, setPaneCloseSignal] = useState(0);
  const seenStartedAt = useRef<string | null>(null);
  const killBaseline = useRef("");
  const serverStartedAt = room$.serverStartedAt;
  const routerClient = useMemo(
    () =>
      routerBase === ""
        ? null
        : new NdmspcRoomClient({
            baseUrl: routerBase,
            ...(authHeaders === undefined ? {} : { getAuthHeaders: authHeaders }),
          }),
    [routerBase, authHeaders],
  );

  const roomSession = room$.session;

  // A session the room no longer holds (a light reset, or a session cleared here or elsewhere) must not
  // leave this browser pointing at its branch: drop the saved work that named it, and a focus on a step
  // it carried. The workspace schemas go with it in the frame handler (see `ngntHandler`).
  const roomSessions = room$.sessions;
  const lastSessionIds = useRef<string[] | null>(null);
  useEffect(() => {
    const ids = roomSessions.map((one) => one.id);
    const previous = lastSessionIds.current;
    lastSessionIds.current = ids;
    if (previous === null || ids.length >= previous.length) return;
    dropStaleSessions(ids);
    if (ids.length === 0) setFocus(null);
  }, [roomSessions]);

  /**
   * Empties the room in place: the server's light reset (`ndmspc/empty`) drops every session and its
   * drawings and answers with a broadcast, so every viewer empties without a reload and the websocket
   * connection stays. Nothing navigates here, unlike the hard `resetRoom`.
   */
  const emptyRoom = () => {
    setPendingEmpty(false);
    if (emptyToolName === "") return;
    void room$
      .invoke(emptyToolName, { method: "DELETE" })
      .then(() => {
        // Same local cleanup a killed room performs (see the restart effect), minus the reload.
        roomSession.clearDialog();
        roomSession.cancelAll();
        clearRoomBusy();
        endAllActivity();
        setFocus(null);
        setPanel("none");
      })
      .catch((error: unknown) =>
        notify({
          level: "error",
          title: "Could not empty the room",
          description: messageOf(error),
        }),
      );
  };

  /**
   * Starts over: forgets the room's stored session so the next entry is empty - which is what keeps a
   * room that died of a heavy session from restoring it and dying again. The reload is the user's to
   * press, so nothing navigates under them.
   */
  const startFresh = () => {
    if (routerClient === null || roomId === "") {
      setFreshCleared(true);
      return;
    }
    void routerClient
      .clearSession(roomId)
      .then(() => setFreshCleared(true))
      .catch((error: unknown) =>
        notify({
          level: "error",
          title: "Could not clear the room's session",
          description: messageOf(error),
        }),
      );
  };

  useEffect(() => {
    if (serverStartedAt === null) return; // the room has not said yet
    const current = String(serverStartedAt);
    const previous = seenStartedAt.current;
    seenStartedAt.current = current;
    // First sight, or the same process: nothing to report.
    if (previous === null || previous === current) return;
    if (routerClient === null || roomId === "") return;
    let cancelled = false;
    void routerClient
      .status(roomId)
      .then((answer) => {
        if (cancelled) return;
        const error = answer.lastError;
        // A graceful restart (an image roll) leaves no failure behind, so it is not a kill.
        if (error === undefined) return;
        // A death reported at a new time, or with another restart count, is a new death rather than
        // the one already known about.
        const signature = `${error.reason}:${error.at}:${error.restarts}`;
        if (signature === killBaseline.current) return;
        killBaseline.current = signature;
        setKilled({ reason: error.reason, message: error.message });
        // Everything the dead room left open belonged to it: the dialog a tool raised, every wait the
        // app was showing (the requests behind them can never be answered), the Explorer's step focus,
        // and this view's own dialogs. The pane is remounted by the bump below, closing the run dialog
        // it holds. This runs off the status reply rather than in the effect body, so it is not a
        // setState during an effect.
        roomSession.clearDialog();
        roomSession.cancelAll();
        clearRoomBusy();
        endAllActivity();
        setFocus(null);
        setPanel("none");
        setSettingsOpen(false);
        setUpdateAsked(false);
        setFilesOpen(false);
        setPendingDelete(null);
        setPendingClearSession(null);
        setPendingExit(false);
        setPendingUpload(null);
        setUploadResult(null);
        setPaneCloseSignal((count) => count + 1);
      })
      .catch(() => {
        // A router that cannot be read says nothing; the restart is still visible in the room itself.
      });
    return () => {
      cancelled = true;
    };
  }, [serverStartedAt, routerClient, roomId, roomSession]);

  /**
   * Somebody else acted on this room from another browser.
   *
   * - **Deleted**: say so, then leave. `onExit` clears the link's parameters (so a reload shows the app
   *   rather than re-entering a room that is gone), and the window event is what the app listens for to
   *   bring up its rooms list — the library cannot know which views a build serves.
   * - **Rolled**: the room was updated onto another revision. This page is the one the old revision
   *   served, so the existing "reload" banner says exactly the right thing.
   *
   * `checkNow` is the socket giving up: the pane already knows the room stopped answering, so the
   * router is asked right then instead of waiting out the poll — which turns "did not answer after 6
   * attempts" into "it was deleted" as soon as that is known.
   */
  useRoomLifecycle({
    client: routerClient,
    room: roomId,
    checkNow: room$.reconnectExhausted,
    onEvent: (event) => {
      if (event.type === "blocked") {
        // The room exists and the router named why it cannot start: the banner below says that
        // instead of guessing at a deletion.
        setStartBlocked(event.error);
        return;
      }
      if (event.type === "resumed") {
        // The room can start again. Nothing reconnects by itself: a room must not wake because a
        // viewer left its page open - Try again / Reconnect is the deliberate act.
        setStartBlocked("");
        return;
      }
      if (event.type === "rolled") {
        setRoomUpdated(true);
        return;
      }
      notify({
        level: "error",
        title: `Room "${roomId}" was deleted`,
        description:
          "It was removed from another browser. You are being taken back to the rooms list.",
      });
      onExit?.();
      window.dispatchEvent(new CustomEvent(ROOM_GONE_EVENT, { detail: { room: roomId } }));
    },
  });

  return (
    <TooltipProvider delay={300}>
      <div
        className={cn(
          "relative flex h-full w-full flex-col overflow-hidden bg-background text-foreground",
          className,
        )}
        role="region"
        aria-label={title}
      >
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-3 py-2">
          {onExit || readOnly ? (
            readOnly ? (
              // A read-only visitor (an ro link, or a guest) has no SPA "back to the room list" to take -
              // it was often reached by a link - so its way out is a reload of the app root.
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.location.assign("/")}
                title="Reload the app"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reload</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={back}
                title="Back to the room list"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </Button>
            )
          ) : null}
          {/* The name opens the room's own info - the router's account of the room, the fields the
              rooms list shows for it. A room with no id (a bare `/api` URL) has nothing to ask the
              router about, so then the name is only a name. The panel hangs off the name that opens
              it; the view-level overlay behind it is at the bottom of this tree. */}
          <div className="relative">
            <h1 className="flex items-center gap-1.5 text-sm font-semibold">
              {roomId !== "" ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        onClick={() => setPanel((open) => (open === "status" ? "none" : "status"))}
                        aria-expanded={panel === "status"}
                        aria-label="Room info"
                        className="-mx-1 inline-flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-muted/60"
                      />
                    }
                  >
                    <Server className="h-4 w-4 text-primary" />
                    {title}
                    <Info className="h-3 w-3 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent>Room info</TooltipContent>
                </Tooltip>
              ) : (
                <>
                  <Server className="h-4 w-4 text-primary" />
                  {title}
                </>
              )}
            </h1>
            {panel === "status" ? (
              <RoomStatusPanel
                routerBase={routerBase}
                roomId={roomId}
                getAuthHeaders={authHeaders}
                owner={owner}
                email={ownerEmail}
                {...(access === undefined ? {} : { access })}
                {...(token === undefined ? {} : { token })}
                onClose={() => setPanel("none")}
              />
            ) : null}
          </div>
          {/* The room's own menu: connecting, the access level, the message log, and the room's settings
                (what it is, and what this view talks to). It sits by the room's name - the one place that
                says which room this is - rather than at the row's end, where it read as one more control. */}
          <RoomMenu
            title={title}
            // The switch is offered only to a link that was **entered** at read-write. A link opened
            // read-only never gets it, whatever tokens the router would hand out: the level a link was
            // given is the level it keeps, and offering the other one would be handing out an escalation
            // from the very link that was shared to avoid one.
            {...(access === undefined || accessLevel === "ro"
              ? {}
              : { level, onLevelChange: switchLevel })}
            connectionActive={connectionActive}
            onConnect={applyUrl}
            onDisconnect={disconnect}
            onLogs={() => setPanel((open) => (open === "logs" ? "none" : "logs"))}
            logsOpen={panel === "logs"}
            onRefreshTools={() => void room$.refreshTools()}
            toolsLoading={room$.toolsLoading}
            onSettings={() => setSettingsOpen(true)}
          />

          {/* The level always read, wherever it is changed: the menu offers the choice, the bar says
                which of them this view is on. */}
          {access !== undefined || accessLevel !== undefined ? (
            <LevelControl level={level} />
          ) : null}
          {/* Where this view points, for a viewer who was not handed a room by the list (`showUrl`): the
              `/api` URL can be typed and applied here, with the button to connect it. A room link carries
              its own, so it shows neither — there is nothing left to point anywhere. */}
          {showUrl ? (
            <div className="flex items-center gap-1.5">
              <Input
                value={draftUrl}
                disabled={connectionActive}
                onChange={(event) => setDraftUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyUrl();
                }}
                placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
                aria-label="Room API URL"
                className="h-7 w-56 text-xs"
              />
              {connectionActive ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={disconnect}
                  title="Disconnect from the room"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </Button>
              ) : (
                // A disconnected room has nothing else drawing the eye to the one control that opens
                // it, so the button pulses the way Create does on an empty rooms list — for a few
                // seconds after it appears, then it settles.
                <span className="relative inline-flex">
                  {connectPulse ? (
                    <>
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-lg bg-primary/30 motion-safe:animate-ping [animation-duration:3.5s]"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-lg bg-primary/20 motion-safe:animate-ping [animation-delay:1.4s] [animation-duration:3.5s]"
                      />
                    </>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={applyUrl}
                    title="Connect to the room"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    Connect
                  </Button>
                </span>
              )}
            </div>
          ) : null}
          {/* Storage stays in the row — it is what the room holds, used while working. Connecting
              and the access level are the menu's, at the row's end; Logs also has its own button
              here, beside what the room is doing. */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!connected || readOnly}
            onClick={openFiles}
            title={
              readOnly
                ? "Storage — a read-only link may not change what the room holds"
                : "Storage (until the room scales to zero)"
            }
            data-tour="field:storage"
          >
            <Database className="h-3.5 w-3.5" />
            Storage
          </Button>
          <Button
            type="button"
            variant={panel === "logs" ? "default" : "outline"}
            size="sm"
            aria-pressed={panel === "logs"}
            onClick={() => setPanel((open) => (open === "logs" ? "none" : "logs"))}
            title={panel === "logs" ? "Hide the room logs" : "Show the room logs"}
          >
            <ScrollText className="h-3.5 w-3.5" />
            Logs
          </Button>
          {/* Ask everyone to reload — the owner's own button, for when a viewer is stuck on an older page:
              the room broadcasts what it is told, so every client (this one included) reloads onto whatever
              the room is serving now. It carries no image, because it is not about a new revision: it says
              "reload where you are", which is what fixes a page whose chunks the room no longer has. Only an
              owner has it - a guest may look, not command. */}
          {readOnly || !connected ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                // A value that differs on every press: the clients reload when the signal *changes*, so a
                // second press has to look different from the first one they have already seen.
                void room$
                  .invoke("ndmspc/reload", { method: "POST", image: `manual-${Date.now()}` })
                  .catch(() => {});
              }}
              title="Ask every viewer of this room — this one included — to reload the page"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload all
            </Button>
          )}
          {/* Reset, in two strengths. **Empty room** drops every session and drawing in place: the
              server broadcasts the empty room, so every viewer follows and this connection stays.
              **Reset room** is the hard one — the whole room is rebuilt as if freshly started, which
              answers with no broadcast, so it reloads. Both ask first (see the dialogs), and only an
              owner has them, like Reload all. */}
          {readOnly || !connected ? null : (
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    title="Empty this room in place, or reset it to a freshly started one"
                  />
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
                <ChevronDown className="h-3 w-3" />
              </MenuTrigger>
              <MenuContent>
                <MenuItem
                  onClick={() => setPendingEmpty(true)}
                  disabled={emptyToolName === ""}
                  title={
                    emptyToolName === ""
                      ? "This room does not offer an in-place empty"
                      : "Clear every session and drawing — the connection stays"
                  }
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  Empty room
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  variant="destructive"
                  onClick={() => setPendingReset(true)}
                  title="Reset the room to a freshly started one — its combinations, drawings and saved state are all dropped"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  Reset room (hard)
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
          {/* A newer image than this room runs, when the router reports one: beside Storage, where the room's
              own facts live, rather than in the tools toolbar where it was a control among controls. It jumps
              to be noticed, and pressing it asks before rolling (see the dialog below). */}
          {update === null || readOnly ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={update.busy === true}
              onClick={() => setUpdateAsked(true)}
              className="text-amber-600"
              title={
                update.error !== undefined && update.error !== ""
                  ? `Could not update the room: ${update.error}`
                  : "A newer version is available — press to roll this room onto it"
              }
            >
              {update.busy === true ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUpCircle className="h-3.5 w-3.5 animate-bounce" />
              )}
              Update
            </Button>
          )}
          {/* What went wrong, where it happened. */}
          {uploadError !== "" ? (
            <span className="min-w-0 truncate text-[11px] text-destructive" title={uploadError}>
              {uploadError}
            </span>
          ) : null}
          {room$.error !== null ? (
            <span
              className="min-w-0 truncate text-[11px] text-destructive"
              title={room$.error.message}
            >
              {room$.error.message}
              {room$.error.code !== "" ? ` (${room$.error.code})` : ""}
            </span>
          ) : null}

          {/* The connection state sits on the right and is the info panel's opener; the
              details it used to spell out (endpoint, user, clients, heartbeat) are in the
              panel itself. Sync sits beside it: this client's own follow-the-room switch. */}
          <div className="ml-auto flex items-center gap-2">
            <label
              className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
              title="Following the room's live updates. Fixed for now: the freeze this switch offered is not
                the behaviour it should have, so it is shown checked and cannot be changed until it is."
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={sync}
                // Fixed for now (see the title): the switch is a statement rather than a choice, so it is
                // disabled rather than offering a freeze whose behaviour is not the one wanted.
                disabled
                onChange={(event) => changeSync(event.target.checked)}
              />
              Sync
            </label>
            {/* What the room is doing, whoever started it: a run in flight is worth seeing, and on a
                read-only link it is the only way to tell it apart from an idle room. */}
            {busyActions > 0 ? (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-600"
                title="The room is working on something — what a tool draws lands in the pads as it finishes."
              >
                <Loader2 className="h-3 w-3 animate-spin" />
                working
              </span>
            ) : null}
            <StatusChip
              phase={room$.phase}
              clients={room$.clients}
              reconnecting={room$.reconnecting}
              exhausted={room$.reconnectExhausted}
              // A room that cannot get past authentication has one way out, and the chip already says
              // what it is (`sign-in required`): it goes straight there rather than opening a panel whose
              // only useful button is the same thing. Any other phase opens the panel, as before.
              onClick={
                room$.phase === "auth_error" && onSignIn !== undefined
                  ? onSignIn
                  : () => setPanel((open) => (open === "info" ? "none" : "info"))
              }
              {...(room$.phase === "auth_error" && onSignIn !== undefined
                ? { title: "Sign in again" }
                : {})}
            />
          </div>
        </header>

        {/* The room was changed from its own info panel: what it runs at is new, so the cluster is
            replacing its revision — this page is the one it served before, and its socket goes with
            it. A reload is what reconnects to the room that exists now. */}
        {roomUpdated ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/10 px-3 py-1.5 text-[11px] text-foreground"
          >
            <span>
              The room was updated — it is preparing, and this page is the one it served before.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ml-auto flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <RefreshCw className="h-3 w-3" />
              Reload
            </button>
          </div>
        ) : null}

        {/* The room's process was killed and came back (an OOM, most of the time). What it was running
            is gone with it, so say so plainly; starting over is offered, and the reload that follows
            is the user's to press. A read-only room can reload but not clear (that is a router write). */}
        {killed !== null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-3 py-1.5 text-[11px] text-foreground"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" />
            <span>
              {freshCleared
                ? "The room's session was cleared — reload to start from an empty room."
                : killed.reason === "OOMKilled"
                  ? "The room was killed: it ran out of memory and restarted, so whatever it was running is gone."
                  : `The room was restarted (${killed.reason}) — whatever it was running is gone.`}
              {!freshCleared && killed.message !== "" ? ` ${killed.message}` : ""}
            </span>
            {freshCleared || readOnly ? (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ml-auto flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RefreshCw className="h-3 w-3" />
                Reload
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={startFresh}
                  className="ml-auto flex items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 font-medium text-destructive-foreground transition-colors hover:bg-destructive/90"
                >
                  <Trash2 className="h-3 w-3" />
                  Start new from scratch
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 font-medium transition-colors hover:bg-accent"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setKilled(null);
                setFreshCleared(false);
              }}
              className="rounded-full px-1.5 py-0.5 text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Dismiss"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        ) : null}

        {/* The automatic reconnect ran out of attempts: the room stopped answering and no more tries are
            made on their own. Usually it was deleted (or its pod never came back), so say what happened
            and leave the choice — trying again is one click, and the room's own URL may be edited in the
            settings dialog if it moved. Nothing is retried behind the user's back from here. */}
        {room$.reconnectExhausted && !connected ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-foreground"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              {startBlocked !== "" ? (
                <>
                  This room exists, but the cluster has no room to start it right now
                  {startBlocked !== "" ? ` — ${startBlocked}` : ""}. It starts by itself when
                  capacity frees; reconnect then.
                </>
              ) : (
                <>
                  The connection to this room was lost, and it did not answer after{" "}
                  {MAX_RECONNECT_ATTEMPTS} attempts. It may have been deleted or stopped.
                </>
              )}
            </span>
            <button
              type="button"
              onClick={retryConnection}
              className="ml-auto flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <RefreshCw className="h-3 w-3" />
              Reconnect
            </button>
          </div>
        ) : null}

        {/* The room never answered, or the router says it cannot be started: an empty room behind a
            "reconnecting" chip has no way out on its own, so say what happened and offer the rooms list
            or another try. The inline banner below stays as the quiet reminder once this is dismissed. */}
        <Dialog
          open={connectFailed}
          onOpenChange={(open) => {
            if (!open) dismissConnectFailure();
          }}
        >
          {/* Above the app's global layers (the activity overlay at z-10000 and the tour at z-10005):
              a room that cannot open is the thing the user has to act on, whatever else is showing. */}
          <DialogContent className="z-[10020]" overlayClassName="z-[10015]">
            <DialogHeader>
              <DialogTitle>Cannot open “{title}”</DialogTitle>
              <DialogDescription>
                {startBlocked !== ""
                  ? `The room could not be started: ${startBlocked}`
                  : `The room did not answer after ${MAX_RECONNECT_ATTEMPTS} attempts. It may still be starting, or it may no longer exist.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              {/* The one way out, and it is a plain button: it **dismisses** the failure (records every key
                  the room could report now, and stops wanting the connection), which is what makes the
                  close stick. A `Dialog.Close` only drops the popup, and the state that opened it puts it
                  straight back — that is why the ✕ looked dead. Escape and the ✕ go through the same
                  dismissal (the root's `onOpenChange`).
                  A view entered from the rooms list also leaves it: there is a list to go back to, and a
                  dismissed failure behind an empty room has no other way out. */}
              <Button
                type="button"
                onClick={() => {
                  dismissConnectFailure();
                  onExit?.();
                }}
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* The room's own settings: what the room is (its size, a config to put into it — the same
            form the rooms view's Edit opens), and what this view talks to (the URL, the tool list).
            Gathered here so the bar above keeps only what is used while working. */}
        <RoomSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          routerBase={routerBase}
          roomId={roomId}
          getAuthHeaders={authHeaders}
          owner={owner}
          email={ownerEmail}
          onUpdated={() => setRoomUpdated(true)}
          showUrl={showUrl}
          apiUrl={draftUrl}
          onApiUrlChange={setDraftUrl}
          placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
          connectionActive={connectionActive}
          onConnect={applyUrl}
          onDisconnect={disconnect}
        />

        {/* Stored correctly: where it landed, and that it does not outlive the pod. */}
        {uploadResult !== null ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setUploadResult(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>File uploaded</DialogTitle>
                <DialogDescription>
                  Stored in the room at{" "}
                  <span className="font-mono text-foreground">{uploadResult.path}</span>
                  {uploadResult.bytes > 0 ? ` (${formatBytes(uploadResult.bytes)})` : ""}.
                </DialogDescription>
              </DialogHeader>
              <p className="text-[11px] text-muted-foreground">
                It lives only until this room goes idle (scales to zero) — upload it again, or open
                it by URL, when it must last longer.
              </p>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => copyPathAndClose(uploadResult.name)}
                  title="Copy the path and close Storage"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy path
                </Button>
                <Button onClick={() => setUploadResult(null)}>Close</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* What the room holds: each file with its size and a copyable path. */}
        {filesOpen ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setFilesOpen(false);
            }}
          >
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Storage</DialogTitle>
                <DialogDescription>
                  Files in the room. They live only until the room goes idle (scales to zero) — copy
                  a path to pass it to a tool, or add a file to bring one in.
                </DialogDescription>
              </DialogHeader>

              {/* What the room holds against its ceiling; the "of" half is dropped when unlimited. */}
              {filesLimits !== null ? (
                <p className="text-[11px] text-muted-foreground">
                  {formatBytes(filesUsage.usedBytes)} in use
                  {filesLimits.maxStorageBytes > 0
                    ? ` of ${formatBytes(filesLimits.maxStorageBytes)}`
                    : ""}
                  {filesLimits.maxFileBytes > 0
                    ? ` · each file at most ${formatBytes(filesLimits.maxFileBytes)}`
                    : ""}
                </p>
              ) : null}

              {/* Bring a file in: the toolbar's Upload, moved into the dialog. */}
              <div className="flex items-center gap-2">
                {readOnly ? null : (
                  <label
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-input bg-background px-2 text-xs font-medium transition-colors hover:bg-accent",
                      (uploading || !connected) && "pointer-events-none opacity-50",
                    )}
                    title="Add a file to the room (until it scales to zero)"
                    data-tour="field:storage:add"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Add file
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploading || !connected}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file !== undefined) uploadFile(file);
                      }}
                    />
                  </label>
                )}
                {uploading && uploadProgress !== null ? (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${percentOf(uploadProgress)}%` }}
                      />
                    </div>
                    <span
                      className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
                      title={uploadName}
                    >
                      {transferLabel(uploadProgress)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={cancelUpload}
                      title="Cancel the upload"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : null}
              </div>
              {uploadError !== "" ? (
                <p className="text-[11px] text-destructive">{uploadError}</p>
              ) : null}
              {filesError !== "" ? (
                <p className="text-[11px] text-destructive">{filesError}</p>
              ) : null}
              <div
                className="max-h-72 overflow-auto rounded border border-border/40 bg-muted/20 p-2"
                data-tour="field:storage:table"
              >
                <table className="w-full table-fixed border-collapse">
                  <thead>
                    <tr className="text-[10px]">
                      {/* Name carries no width of its own, so with `table-fixed` it takes every
                          column left over - the space a long file name needs. */}
                      <FileSortHeader
                        label="Name"
                        column="name"
                        sort={filesSort}
                        onSort={toggleFilesSort}
                      />
                      <FileSortHeader
                        label="Size"
                        column="size"
                        align="right"
                        widthClass="w-20"
                        sort={filesSort}
                        onSort={toggleFilesSort}
                      />
                      <FileSortHeader
                        label="Modified"
                        column="modified"
                        align="right"
                        widthClass="w-24"
                        sort={filesSort}
                        onSort={toggleFilesSort}
                      />
                      <th className="w-24 px-2 py-1" />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedFiles.map((entry) => {
                      const active = downloading?.name === entry.name ? downloading : null;
                      return (
                        <tr key={entry.path} className="border-t border-border/30">
                          {/* Each cell of a file's own row carries an anchor naming that file, so a tour
                              can point at one file (`field:storage:cernstaff.root:size`, say) rather than
                              at the table's columns. */}
                          <td
                            className="truncate px-2 py-1 text-[12px] text-foreground"
                            title={entry.name}
                            data-tour={`field:storage:${entry.name}:file`}
                          >
                            {entry.name}
                          </td>
                          <td
                            className="px-2 py-1 text-right text-[11px] whitespace-nowrap text-muted-foreground tabular-nums"
                            data-tour={`field:storage:${entry.name}:size`}
                          >
                            {active !== null ? transferLabel(active) : formatBytes(entry.size)}
                          </td>
                          <td
                            className="px-2 py-1 text-right text-[11px] whitespace-nowrap text-muted-foreground tabular-nums"
                            title={entry.modified > 0 ? formatClock(entry.modified) : ""}
                            data-tour={`field:storage:${entry.name}:modified`}
                          >
                            {entry.modified > 0 ? formatAge(entry.modified, filesNow) : "–"}
                          </td>
                          <td className="px-1 py-1">
                            <div className="flex items-center justify-end gap-0.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => copyPathAndClose(entry.name)}
                                title={`Copy ${entry.name} — closes Storage`}
                                aria-label={`Copy the path of ${entry.name} and close Storage`}
                                data-tour={`field:storage:${entry.name}:copy`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                disabled={downloading !== null}
                                onClick={() => downloadFile(entry.name)}
                                title={`Download ${entry.name}`}
                                aria-label={`Download ${entry.name}`}
                                data-tour={`field:storage:${entry.name}:download`}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              {readOnly ? null : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={downloading !== null}
                                  onClick={() => setPendingDelete(entry.name)}
                                  title={`Delete ${entry.name}`}
                                  aria-label={`Delete ${entry.name}`}
                                  data-tour={`field:storage:${entry.name}:delete`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {files.length === 0 && !filesLoading ? (
                      <tr>
                        <td className="px-2 py-2 text-[11px] text-muted-foreground" colSpan={4}>
                          No files.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <DialogFooter>
                {downloading !== null ? (
                  <Button variant="outline" onClick={cancelDownload} title="Cancel the download">
                    Cancel download
                  </Button>
                ) : null}
                <Button variant="outline" onClick={loadFiles} disabled={filesLoading}>
                  {filesLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Refresh
                </Button>
                <Button onClick={() => setFilesOpen(false)}>Close</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* Delete one file: confirm, since it cannot be undone. */}
        {pendingDelete !== null ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingDelete(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete file</DialogTitle>
                <DialogDescription>
                  Remove <span className="font-medium text-foreground">{pendingDelete}</span> from
                  the room? Its storage is freed, and this cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingDelete(null)}>
                  Cancel
                </Button>
                <Button onClick={() => deleteFile(pendingDelete)}>Delete</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* Resetting the room: confirm, since it takes every session, every drawing and the saved
            state with it — the room is as it would be if it had just started. */}
        {pendingReset ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingReset(false);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reset room</DialogTitle>
                <DialogDescription>
                  Reset this room to a freshly started one? Every combination, every session's
                  drawings and the room's saved state are dropped, and every viewer starts empty.
                  This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingReset(false)}>
                  Cancel
                </Button>
                <Button onClick={resetRoom}>Reset room</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* The light reset: sessions and drawings go, the connection stays. Confirmed like the hard
            one, since it still takes every session this room holds. */}
        {pendingEmpty ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingEmpty(false);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Empty room</DialogTitle>
                <DialogDescription>
                  Delete every session and drawing in this room? The room stays connected and every
                  viewer starts empty. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingEmpty(false)}>
                  Cancel
                </Button>
                <Button onClick={emptyRoom}>Empty room</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* Clear one session: confirm, since the file it opened and every step under it go, and it
            cannot be undone. */}
        {pendingClearSession !== null ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingClearSession(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Clear session</DialogTitle>
                <DialogDescription>
                  Remove the session{" "}
                  <span className="font-medium text-foreground">{pendingClearSession}</span> — its
                  open file and every step under it — from the room? This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingClearSession(null)}>
                  Cancel
                </Button>
                <Button onClick={() => clearSession(pendingClearSession)}>Clear session</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* Leaving with unsaved session changes: they live only in this tab's memory until saved, so
            Back asks before dropping them. Either way the sessions the room no longer has are dropped
            from what is stored for it. */}
        {pendingExit ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingExit(false);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Unsaved session changes</DialogTitle>
                <DialogDescription>
                  Your changes to this room&apos;s sessions are not saved in this browser yet. Save
                  them before leaving, or leave and lose them.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingExit(false)}>
                  Cancel
                </Button>
                <Button variant="outline" onClick={leaveRoom}>
                  Discard and leave
                </Button>
                <Button onClick={saveAndLeave}>Save and leave</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* A name the room already holds: keep the name and replace the file, or upload under another. */}
        {pendingUpload !== null ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setPendingUpload(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>File already exists</DialogTitle>
                <DialogDescription>
                  The room already holds a file named{" "}
                  <span className="font-medium text-foreground">
                    {pendingUpload.name.replace(/.*[\\/]/, "")}
                  </span>
                  .
                </DialogDescription>
              </DialogHeader>

              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-primary"
                  checked={overwriteExisting}
                  onChange={(event) => setOverwriteExisting(event.target.checked)}
                />
                Overwrite the existing file
              </label>

              {overwriteExisting ? (
                <p className="text-[11px] text-muted-foreground">
                  The file in the room is replaced.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Upload as</span>
                  <Input
                    value={renameTo}
                    onChange={(event) => setRenameTo(event.target.value)}
                    aria-label="New file name"
                    placeholder="new-name.root"
                  />
                </div>
              )}

              <DialogFooter>
                <Button
                  disabled={!overwriteExisting && renameTo.trim() === ""}
                  onClick={() => {
                    const file = pendingUpload;
                    setPendingUpload(null);
                    if (overwriteExisting) uploadFile(file, { force: true });
                    else uploadFile(file, { name: renameTo.trim() });
                  }}
                >
                  Upload
                </Button>
                <Button variant="outline" onClick={() => setPendingUpload(null)}>
                  Cancel
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}

        {/* The analysis view or the tool panel; handing the tool panel this room's session keeps both
            the panel and the toolbar's refresh on one connection, so the panel shows no refresh
            button of its own.

            The Explorer holds the tree, the inspector and the pads, and the pads follow this room's
            stream (a tool's envelopes fill them, and a click in a pad goes back out over the same
            session), so it is only *hidden* while the tools are shown: unmounting it would throw away
            what it holds and lose a drawing that arrives while the tools are in use. Its handler only
            watches, so the tree keeps reading the same frames. */}
        <NdmspcRoomPane
          // Keyed on the reset signal: a killed room's pane is remounted, which is what closes the run
          // dialog and any other dialog the pane itself holds (they belonged to the process that died).
          key={`room-pane-${paneCloseSignal}`}
          apiUrl={activeUrl}
          session={room$.session}
          readOnly={readOnly}
          onToolTour={startToolTour}
          onHelp={openHelp}
          {...(readOnly ? {} : { onClearSession: (id: string) => setPendingClearSession(id) })}
          {...(group === "" ? {} : { group })}
          onGroupChange={changeGroup}
          onSessionChange={changeSession}
          onOpenInfo={() => setPanel("info")}
          padsEmpty={
            <div className="flex flex-col items-center gap-1">
              <span>Nothing drawn yet.</span>
              <span className="text-[11px] text-muted-foreground">
                A tool that draws sends its object here.
              </span>
            </div>
          }
        />

        {/* Clicking anywhere else closes the room-info panel, which hangs off the room's name in the
            header (see its trigger): this is only the overlay behind it. */}
        {panel === "status" ? (
          <div
            className="absolute inset-0 z-30"
            onClick={() => setPanel("none")}
            aria-hidden="true"
          />
        ) : null}

        {/* The update, asked before anything else is done in the room: a roll replaces this revision under
            whoever is in it, so the decision belongs here - with the door held shut until it is made - rather
            than in a corner of the toolbar to be noticed later. It is a dialog and not a banner because a
            banner is something to work past, and what it warns about is the work itself. */}
        <Dialog
          // Only ever asked for from the toolbar mark: "there is a newer version" is the rooms view's question
          // to ask, at its Enter button, before anybody is inside the room (see `NdmspcRooms`). Inside, the
          // mark is a nudge whose press is confirmed here.
          open={!readOnly && updateAsked && update !== null}
          onOpenChange={(next) => {
            if (!next) setUpdateAsked(false);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>A newer version of this room is available</DialogTitle>
              <DialogDescription>
                {/* Two labelled tags, and no more: the references are long enough to wrap and to say nothing
                    a reader is comparing anyway (both halves of a reference are the same), so the row shows
                    what differs - the tag - with the whole reference one hover away. */}
                <span className="block">
                  <span className="inline-block w-16 text-muted-foreground">current</span>
                  <span className="font-mono text-[11px] text-foreground" title={image}>
                    {image === undefined || image === "" ? "unknown" : imageTagOf(image)}
                  </span>
                </span>
                <span className="mt-1 block">
                  <span className="inline-block w-16 text-muted-foreground">new</span>
                  <span className="font-mono text-[11px] text-foreground" title={update?.to}>
                    {update?.to === undefined || update.to === ""
                      ? "a newer image"
                      : imageTagOf(update.to)}
                  </span>
                </span>
                <span className="mt-2 block">
                  {update?.busy === true
                    ? "Updating. Closing this only hides it: the update carries on either way, and the room will be reloaded automatically."
                    : "Updating rolls this room onto the new version and reloads this page on it. You can roll back in Rooms view → Room info."}
                </span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              {/* While the roll runs, closing is all that is left to do - and it does nothing to the update:
                  that carries on, and the page reloads when the new revision is serving. A disabled button
                  would suggest otherwise, so this one says what it does instead. */}
              {update?.busy === true ? (
                <Button
                  variant="outline"
                  onClick={() => setUpdateAsked(false)}
                  title="Hide this message — the room is updating, and this page reloads on the new version when it is ready"
                >
                  Close
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setUpdateAsked(false);
                  }}
                >
                  Keep working on this revision
                </Button>
              )}
              <Button disabled={update?.busy === true} onClick={updateRoom}>
                {update?.busy === true ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Update now
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* The info floats over the view; the log is a modal dialog with its own backdrop. */}
        {panel === "info" ? (
          <>
            <div
              className="absolute inset-0 z-30"
              onClick={() => setPanel("none")}
              aria-hidden="true"
            />
            <RoomInfoPanel
              room={room$}
              apiUrl={activeUrl}
              {...(image === undefined ? {} : { image })}
              onSignIn={onSignIn}
              onClose={() => setPanel("none")}
            />
          </>
        ) : null}
        {panel === "logs" ? (
          <RoomMessageLog
            messages={messages}
            onClose={() => setPanel("none")}
            loadServerLogs={loadServerLogs}
            onClearMessages={room$.clearMessages}
            onClearServerLogs={clearServerLogs}
            maxLines={logLines}
          />
        ) : null}
      </div>
    </TooltipProvider>
  );
}

/** The tag half of an image reference (`repo/base:v1.4.0` -> `v1.4.0`): what fits on a line, with the
 *  whole reference on hover. A reference that names no tag reads as itself. */
function imageTagOf(image: string): string {
  const colon = image.lastIndexOf(":");
  return colon === -1 ? image : image.slice(colon + 1);
}

/** The room's own access token, as the link this page was opened on carries it (`?token=…`).
 *
 *  It is what the room presents to the router, which cannot otherwise tell an owner's link from a guest's:
 *  the role **is** the token's level there, so a read-only link is refused the room's own management
 *  actions. A link with no token (a room that enforces nothing, or a page opened with the URL typed)
 *  presents none, and the router falls back to what it knows about who is asking. */
function linkTokenOf(url: string): string {
  const marker = "token=";
  const at = url.indexOf(marker);
  if (at === -1) return "";
  return url.slice(at + marker.length).split("&")[0];
}

/** How each level reads: its icon, its short label and what it means.
 *
 *  Named for who holds the link rather than for what the token is called — **Owner** (read-write) and
 *  **Guest** (read-only). The roles are not enforced as roles yet (that is a later change: see the
 *  roles plan), but the words a viewer sees should be the ones the model is heading for, so nobody has to
 *  learn this twice. */
const LEVELS: Record<NdmspcRoomAccessLevel, { Icon: typeof Eye; label: string; title: string }> = {
  rw: {
    Icon: PenLine,
    label: "Owner",
    title: "Owner link: this session may change the room.",
  },
  ro: {
    Icon: Eye,
    label: "Guest",
    title: "Guest link: this session may only look at the room.",
  },
};

/**
 * The level the session is at — read-write, or read-only. With an `onChange` it
 * is a switch between the two (the room handed over both tokens); without one it
 * only says which level the room was entered at.
 */
function LevelControl({
  level,
  onChange,
}: {
  level: NdmspcRoomAccessLevel;
  onChange?: (next: NdmspcRoomAccessLevel) => void;
}) {
  if (onChange === undefined) {
    const { Icon, label, title } = LEVELS[level];
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/40 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
        title={title}
      >
        <Icon className="h-3 w-3" />
        {label}
      </span>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Room access level">
      {(["rw", "ro"] as const).map((option) => {
        const { Icon, label, title } = LEVELS[option];
        return (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={level === option ? "default" : "outline"}
            aria-pressed={level === option}
            onClick={() => onChange(option)}
            title={title}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Button>
        );
      })}
    </div>
  );
}

/**
 * The connection state as a chip, doubling as the info panel's opener (as the
 * legacy header's status did): dot, label and, when connected, the client count.
 */
function StatusChip({
  phase,
  clients,
  reconnecting,
  exhausted = false,
  onClick,
  title = "Server info",
}: {
  phase: NdmspcWsPhase;
  clients: number | null;
  /** Whether a lost connection is being brought back (see `NdmspcWsState.reconnecting`). */
  reconnecting: boolean;
  /** Whether the automatic reconnect gave up, so the chip says so instead of "disconnected". */
  exhausted?: boolean;
  onClick: () => void;
  /** What hovering it says; `Server info` by default, and what the click will do when it is not that. */
  title?: string;
}) {
  const ready = phase === "ready";
  const busy = phase === "connecting" || phase === "authenticating";
  // A socket the client is bringing back is neither ready nor gone. A platform that bounds a
  // request's lifetime closes long-lived sockets routinely, so saying "reconnecting" keeps a routine
  // reconnect from reading as the room being down.
  const returning = reconnecting && !ready && phase !== "auth_error";
  const label = returning
    ? "reconnecting"
    : busy
      ? phase
      : ready
        ? "connected"
        : phase === "auth_error"
          ? "sign-in required"
          : exhausted
            ? "reconnect failed"
            : "disconnected";
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border/40 bg-muted/40 px-2 py-0.5 text-[11px] transition-colors hover:bg-muted/60",
        ready
          ? "text-emerald-600"
          : returning || busy
            ? "text-amber-600"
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
            : returning || busy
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
    </button>
  );
}
