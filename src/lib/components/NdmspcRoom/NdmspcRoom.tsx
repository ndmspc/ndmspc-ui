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
 * The tool panel itself is `NdmspcGroupTools` (grouped by name prefix, the
 * default) or `NdmspcMcpTools` (a flat list) — see `toolsView`. Both are handed
 * this room's session, so the panel and the toolbar read one connection.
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
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Loader2,
  PenLine,
  Plug,
  RefreshCw,
  ScrollText,
  Server,
  Unplug,
  Copy,
  Database,
  Download,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { toolNameOf } from "../../explorer/actions";
import { groupTools, messageOf } from "../../tools";
import {
  clearTourContext,
  countDraw,
  getTourState,
  openHelp,
  setTourContext,
  startToolTour,
  subscribeTour,
} from "../../tour";
import { useNdmspcRoom } from "../../react/useNdmspcRoom";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import { roomIdOf, roomRouterBaseOf } from "../../room";
import type { NdmspcMessageHandler, NdmspcRoomFile, NdmspcWsPhase } from "../../room";
import type { NdmspcRoomAccess, NdmspcRoomAccessLevel } from "../../rooms/types";
import { roomUrlWithToken } from "../../rooms/url";
import type { NdmspcToolsView } from "../../tools";
import { cn } from "../../utils";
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
import RoomInfoPanel from "./RoomInfoPanel";
import RoomMessageLog from "./RoomMessageLog";
import RoomStatusPanel from "./RoomStatusPanel";

/** Default `/api` endpoint, matching `ndmspc-server`'s own default port. */
export const NDMSPC_ROOM_DEFAULT_API_URL = "http://localhost:8080/api";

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
   * Which tool panel the room shows: `"group"` (`NdmspcGroupTools`, tools
   * picked by name-prefix group) or `"mcp"` (`NdmspcMcpTools`, one flat list).
   * Defaults to `"group"`.
   */
  toolsView?: NdmspcToolsView;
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

/** Copies text to the clipboard, ignoring a refused one (an insecure context, or the user). */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Nothing else to do: the clipboard is unavailable.
  }
}

export default function NdmspcRoom({
  apiUrl = NDMSPC_ROOM_DEFAULT_API_URL,
  wsUrl,
  room,
  token,
  getAuthHeaders,
  handlers,
  toolsView = "group",
  autoConnect = true,
  accessLevel,
  access,
  showUrl = true,
  onExit,
  title = "Room",
  timeoutMs,
  className,
}: NdmspcRoomProps) {
  const auth = useOptionalNdmspcAuth();
  const bearerToken = auth?.token ?? null;
  const authHeaders = getAuthHeaders ?? auth?.getAuthHeaders;
  const onSignIn = auth !== null ? () => void auth.login() : undefined;
  const [draftUrl, setDraftUrl] = useState(apiUrl);
  const [activeUrl, setActiveUrl] = useState(apiUrl);
  /** Which floating window is open; they share one overlay and never stack. */
  const [panel, setPanel] = useState<"none" | "info" | "status" | "logs">("none");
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
  // A read-only link may not list the room's tools at all: `tools/list` is a POST,
  // and the room refuses those. The session says so instead of being refused.
  const readOnly = level === "ro";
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
    readOnly,
    wsUrl,
    room,
    token,
    bearerToken,
    getAuthHeaders: authHeaders,
    handlers: sessionHandlers,
  });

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
    // Tell the room, so the others follow rather than staying on the group they had.
    void room$.invoke("group", { method: "PATCH", group: name }).catch(() => {});
  };
  const changeSession = (id: string) => {
    // The server holds it, so every client - including one that joins later - follows the same
    // session, and the combination tree's active path moves with it (the `session` action broadcasts
    // both).
    void room$.invoke("session", { method: "PATCH", session: id }).catch(() => {});
  };
  const renameSession = (id: string, name: string) => {
    // The name is the room's too, so everyone reads the same one. It is only what the session is
    // called - its file, objects, defaults and pads are untouched, and it survives a re-open.
    void room$.invoke("session", { method: "PATCH", session: id, name }).catch(() => {});
  };
  const deleteSession = (id: string, action: string) => {
    // Deleting a session is deleting its first step: the tool's own DELETE closes what the session holds
    // - its file, its objects - and the room drops the node, exactly as deleting that step from the tree
    // does. One way for a session to go away, and the room follows (the broadcast carries the sessions).
    void room$.invoke(toolNameOf(action), { method: "DELETE", path: [id] }).catch(() => {});
  };
  const newSession = (group: string, name: string) => {
    // A fresh session for that group: the room starts it - its first step ready with the tool's own
    // defaults - and names it, and it becomes the session everyone is on. Its first step then fills it,
    // so the same file in two sessions stays two.
    void room$.invoke("session", { method: "PATCH", new: true, group, name }).catch(() => {});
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
  ]);
  useEffect(() => () => clearTourContext(), []);

  // A tool tour asks the Explorer to open a tool's step; that request travels to the pane below.
  const tourState = useSyncExternalStore(subscribeTour, getTourState, getTourState);

  // A live connection, or one being established: the toolbar shows `Disconnect`
  // and the URL field is locked, so it can only be changed once disconnected.
  const connectionActive =
    connected || room$.phase === "connecting" || room$.phase === "authenticating";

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
   * The Storage table's sort: which column, and which way. Name reads A→Z first; a numeric column
   * reads largest first, since that is what one looks at it for. `filesNow` is captured with the
   * list, so the "ago" column and the exact-clock tooltips share one reading.
   */
  const [filesSort, setFilesSort] = useState<{ key: NdmspcRoomSortKey; dir: "asc" | "desc" }>({
    key: "name",
    dir: "asc",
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
          {onExit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onExit}
              title="Back to the room list"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Back</span>
            </Button>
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
                onClose={() => setPanel("none")}
              />
            ) : null}
          </div>
          {access !== undefined || accessLevel !== undefined ? (
            <LevelControl level={level} onChange={access === undefined ? undefined : switchLevel} />
          ) : null}
          {/* The connection state sits on the right and is the info panel's opener; the
              details it used to spell out (endpoint, user, clients, heartbeat) are in the
              panel itself. Sync sits beside it: this client's own follow-the-room switch. */}
          <div className="ml-auto flex items-center gap-2">
            <label
              className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
              title={
                sync
                  ? "Following the room's live updates — uncheck to freeze this view"
                  : "Frozen — check to sync to the room's latest updates"
              }
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={sync}
                onChange={(event) => changeSync(event.target.checked)}
              />
              Sync
            </label>
            <StatusChip
              phase={room$.phase}
              clients={room$.clients}
              reconnecting={room$.reconnecting}
              onClick={() => setPanel((open) => (open === "info" ? "none" : "info"))}
            />
          </div>
        </header>

        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          {showUrl ? (
            <Input
              value={draftUrl}
              disabled={connectionActive}
              onChange={(event) => setDraftUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyUrl();
              }}
              placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
              aria-label="Room API URL"
              className="max-w-md"
            />
          ) : null}
          {connectionActive ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={disconnect}
              title="Disconnect"
              data-tour="room-connect"
            >
              <Unplug className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={applyUrl}
              title="Connect"
              data-tour="room-connect"
            >
              <Plug className="h-3.5 w-3.5" />
              Connect
            </Button>
          )}
          {/* What the room holds: a table of files to copy a path from, and to upload into. */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!connected}
            onClick={openFiles}
            title="Storage (until the room scales to zero)"
          >
            <Database className="h-3.5 w-3.5" />
            Storage
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPanel((open) => (open === "logs" ? "none" : "logs"))}
            title="Show the websocket messages"
            aria-pressed={panel === "logs"}
          >
            <ScrollText className="h-3.5 w-3.5" />
            Logs
          </Button>
          {/* A read-only link has no list to refresh, so the button is not offered. */}
          {readOnly ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!connected || room$.toolsLoading}
              onClick={() => void room$.refreshTools()}
              title="Refresh the tool list"
            >
              {room$.toolsLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Tools
            </Button>
          )}
          {uploadError !== "" ? (
            <span className="truncate text-[11px] text-destructive" title={uploadError}>
              {uploadError}
            </span>
          ) : null}
          {/* The bodies share one toolbar and one surface: a toggle swaps what fills it, so the
              analysis gets the space the tools would have used. */}
          {room$.error !== null ? (
            <span className="truncate text-[11px] text-destructive" title={room$.error.message}>
              {room$.error.message}
              {room$.error.code !== "" ? ` (${room$.error.code})` : ""}
            </span>
          ) : null}
        </div>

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
                  onClick={() => void copyText(uploadResult.path)}
                  title="Copy the full path"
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
              <div className="max-h-72 overflow-auto rounded border border-border/40 bg-muted/20 p-2">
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
                          <td
                            className="truncate px-2 py-1 text-[12px] text-foreground"
                            title={entry.name}
                          >
                            {entry.name}
                          </td>
                          <td className="px-2 py-1 text-right text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                            {active !== null ? transferLabel(active) : formatBytes(entry.size)}
                          </td>
                          <td
                            className="px-2 py-1 text-right text-[11px] whitespace-nowrap text-muted-foreground tabular-nums"
                            title={entry.modified > 0 ? formatClock(entry.modified) : ""}
                          >
                            {entry.modified > 0 ? formatAge(entry.modified, filesNow) : "–"}
                          </td>
                          <td className="px-1 py-1">
                            <div className="flex items-center justify-end gap-0.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => void copyText(entry.path)}
                                title={`Copy ${entry.path}`}
                                aria-label={`Copy the path of ${entry.name}`}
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
          apiUrl={activeUrl}
          session={room$.session}
          toolsView={toolsView}
          readOnly={readOnly}
          onToolTour={startToolTour}
          onHelp={openHelp}
          focus={tourState.focus}
          {...(group === "" ? {} : { group })}
          onGroupChange={changeGroup}
          onSessionChange={changeSession}
          onSessionRename={renameSession}
          onSessionNew={newSession}
          onSessionDelete={deleteSession}
          onOpenInfo={() => setPanel("info")}
          storageKey={roomId === "" ? undefined : `ndmspc.pads.${roomId}`}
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
              onSignIn={onSignIn}
              onClose={() => setPanel("none")}
            />
          </>
        ) : null}
        {panel === "logs" ? (
          <RoomMessageLog messages={messages} onClose={() => setPanel("none")} />
        ) : null}
      </div>
    </TooltipProvider>
  );
}

/** How each level reads: its icon, its short label and what it means. */
const LEVELS: Record<NdmspcRoomAccessLevel, { Icon: typeof Eye; label: string; title: string }> = {
  rw: {
    Icon: PenLine,
    label: "RW",
    title: "Read-write session: this link may change the room.",
  },
  ro: {
    Icon: Eye,
    label: "RO",
    title: "Read-only session: this link may not change the room.",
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
  onClick,
}: {
  phase: NdmspcWsPhase;
  clients: number | null;
  /** Whether a lost connection is being brought back (see `NdmspcWsState.reconnecting`). */
  reconnecting: boolean;
  onClick: () => void;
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
          : "disconnected";
  return (
    <button
      type="button"
      onClick={onClick}
      title="Server info"
      aria-label="Server info"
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
