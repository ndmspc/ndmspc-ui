/**
 * NDMSPC UI — `NdmspcRooms`.
 *
 * Room management for the ndmspc room router: a live list of the rooms the
 * router is tracking, a detail pane with the client/WebSocket URLs, and
 * create/delete/backup/restore. It drives the same MCP endpoint as
 * `ndmspc-room-tui`, so the two stay in sync — both are views over the router's
 * registry.
 *
 * Works inside `NdmspcAuthProvider` (the bearer token is attached automatically)
 * or standalone against an anonymous router.
 */
import {
  BarChart3,
  Download,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDefaultLayout } from "react-resizable-panels";
import type { LayoutStorage } from "react-resizable-panels";

import { useNdmspcRooms } from "../../react/useNdmspcRooms";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import { useAttentionPulse } from "../../react/useAttentionPulse";
import type { NdmspcRoomApplyReport, NdmspcRoomChange } from "../../rooms/NdmspcRoomService";
import { needsUpdateOnEntry, roomAutoUpdate, setRoomAutoUpdate } from "../../rooms/autoUpdate";
import { noteRoomUpdated } from "../../rooms/justUpdated";
import type {
  NdmspcRoomBackup,
  NdmspcRoomConfig,
  NdmspcRoomEntry,
  NdmspcRoomInfo,
  NdmspcRoomRestoreResult,
  NdmspcRoomViewer,
} from "../../rooms/types";
import { roomServingUrl } from "../../rooms/url";
import { cn } from "../../utils";
import NdmspcStats from "../NdmspcStats";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/resizable";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import {
  ConfirmClearSessionDialog,
  ConfirmCloseDialog,
  CreateRoomDialog,
  EditRoomsDialog,
  RestoreRoomsDialog,
  UpdateRoomDialog,
} from "./dialogs";
import { downloadJson } from "./format";
import RoomDetail from "./RoomDetail";
import RoomRouterPanel from "./RoomRouterPanel";
import RoomTable from "./RoomTable";

export interface NdmspcRoomsProps {
  /**
   * Room router base URL (e.g. `http://localhost:8080`), or a full `.../api/mcp`
   * endpoint. Defaults to `""` — the same origin the UI is served from.
   */
  baseUrl?: string;
  /** Seconds between automatic refreshes (`0` = manual only). Defaults to `2`. */
  refreshSeconds?: number;
  /**
   * How many room versions the update dialog lists before its menu scrolls. Defaults to ten: the
   * configured history plus a room's own revisions can still make a long list.
   */
  versionRows?: number;
  /** Supplies the `Authorization` header; defaults to the auth context. */
  getAuthHeaders?: () => Record<string, string>;
  /**
   * Identities that may see every room and not only their own, as emails or user names, spelled the
   * way the router's own `NDMSPC_ROOM_ADMINS` spells them.
   *
   * The router is what enforces it; this decides what the view shows - the owner column, and whether
   * it is looking at its own rooms - for an identity it knows. An entry may name the viewer by email
   * or by user name: the router matches a caller against every identifier its token carries, and so
   * does this. A view that is given no list, or whose identity is in none of them, is shown its own
   * rooms.
   */
  admins?: string[];
  /**
   * The identity to act as while nobody is signed in: a claimed one, since nothing verified it (the
   * app feeds it `VITE_NDMSPC_ANONYMOUS_USER`). The rooms this view creates belong to it, and it is
   * shown only the rooms that are its.
   *
   * A signed-in user wins over it - a login is what knows who you are - and leaving both unset says
   * nothing about the viewer, which the router answers with every room.
   */
  currentUser?: string;
  /**
   * Enters a room: called with the room's `/api` URL (carrying `?room=<id>` and,
   * for a room that enforces access, the token of the selected link level) and
   * the room it is for. The caller decides what "entering" means — the app loads
   * the single-room view, which can then name the room and its level rather than
   * asking for a URL. When omitted, no enter action is offered.
   */
  onEnterRoom?: (apiUrl: string, room: NdmspcRoomEntry) => void;
  /** Heading shown in the toolbar. Defaults to `"Rooms"`. */
  title?: string;
  className?: string;
}

type DialogKind =
  | "none"
  | "create"
  | "edit"
  | "editMany"
  | "delete"
  | "clear"
  | "restore"
  | "import"
  | "update";

/** Which rooms an admin lists: only their own, or only somebody else's. */
type RoomScope = "mine" | "others";

const ROOM_SCOPES: readonly { value: RoomScope; label: string; title: string }[] = [
  { value: "mine", label: "Mine", title: "Only rooms you own (default)" },
  { value: "others", label: "Others", title: "Only rooms owned by someone else" },
];

/** How long the rings spread out of Create on an empty list before settling down: a couple of slow ones,
 *  then quiet. */
const WAVE_MS = 3000;

/** The beat between the view finding itself empty and the rings starting, so they land after it. */
const WAVE_DELAY_MS = 1000;

export default function NdmspcRooms({
  baseUrl = "",
  refreshSeconds,
  versionRows,
  getAuthHeaders,
  admins,
  currentUser,
  onEnterRoom,
  title = "Rooms",
  className,
}: NdmspcRoomsProps) {
  const auth = useOptionalNdmspcAuth();

  // Who this view is: whoever is signed in when there is such a user (a login is what knows), and
  // otherwise the identity this deployment was told to act as - an anonymous one, since nothing
  // verified it. With neither, the view says nothing about itself, which the router answers with
  // every room - what an operator's view wants.
  const profile = auth?.profile ?? null;
  // Every name this view is known by: a token carries both a user name and an email, and an admin
  // list may name either, exactly as the router matches a caller on all of its identifiers.
  const identifiers = [profile?.username, profile?.email, currentUser]
    .map((value) => (value ?? "").trim())
    .filter((value) => value !== "");
  // One string travels with the room requests, and it is the user name: it is what a person answers
  // to, and the router names a room a caller creates after it.
  const owner = identifiers.length > 0 ? identifiers[0] : "";
  // A signed-in token carries both names, and the view claims both: the user name names what it
  // creates, and the email lets an admin list written in emails recognise it. One name alone would do
  // neither, which is why a signed-in admin used to look like a stranger to the router.
  const email = profile?.email !== undefined && profile.email !== owner ? profile.email : "";
  const configuredAdmin = identifiers.some((identity) =>
    (admins ?? []).some((entry) => entry.trim().toLowerCase() === identity.toLowerCase()),
  );
  // Pushed into the service (which just stores it), not used to rebuild it, so a fresh object on a
  // render does not restart polling.
  const viewer: NdmspcRoomViewer = { owner, email, admin: configuredAdmin };

  const rooms = useNdmspcRooms({
    baseUrl,
    refreshSeconds,
    getAuthHeaders: getAuthHeaders ?? auth?.getAuthHeaders,
    // The watcher over the router's websocket authenticates with the token itself (a socket cannot
    // send a header), so the view hands it over when there is one.
    getToken: auth?.getToken,
    viewer,
    // A rejected request asks the auth service for a fresh token; the next poll
    // then carries it.
    onAuthError:
      auth === null
        ? undefined
        : () => {
            void auth.refreshToken();
          },
  });

  // The router holds the admin list, so its answer is the one to trust; the configured list is what
  // a view with no answer from the router - or an older one - has to go on.
  const admin = rooms.admin ?? configuredAdmin;
  // A guest (an authenticated user the deployment does not list as an owner) may look at the rooms but
  // not change them: the server refuses its writes, and the view offers none.
  const guest = rooms.guest === true;
  // An admin starts in the standard-user view; switching to Admin view is explicit. User view shows
  // only their own rooms, no owner column and no Usage.
  const [previewAsUser, setPreviewAsUser] = useState(true);
  const adminView = admin && !previewAsUser;
  // The owner of each room is worth showing whenever the view holds rooms that may not be its own.
  const showOwner = adminView || owner === "";

  /**
   * The room the view is looking at, held by id rather than by row: a room is created (and so
   * selected) while the list is still being refreshed, and a list that reorders under an index would
   * put the selection on a different room. Empty means "the first room", which is what a fresh view
   * shows.
   */
  const [selectedRoom, setSelectedRoom] = useState(() => rooms.justUsed?.room ?? "");
  /**
   * The room the inspector has queued to open as soon as the router reports it active. The intent
   * lives here, not on the row: the table keeps its one Enter action.
   */
  const [enterWhenActive, setEnterWhenActive] = useState("");
  /**
   * The rooms ticked in the table, by id: the rows a delete-several would take. Held by id for the same
   * reason the selection is - a list that reorders under an index would tick the wrong room - and
   * filtered against the list as it is now, so a room that has gone drops out of the count by itself.
   */
  const [checked, setChecked] = useState<readonly string[]>([]);
  /** The rooms a delete was confirmed for, while the dialog asks: one from the pane, or the ticked rows. */
  const [deleteTargets, setDeleteTargets] = useState<readonly string[]>([]);
  /** The rooms a bulk edit is asked for, while its dialog is open. */
  const [editTargets, setEditTargets] = useState<readonly string[]>([]);
  /** What the bulk edit came to, once the router has answered; `null` while it runs. */
  const [editResult, setEditResult] = useState<NdmspcRoomApplyReport | null>(null);
  /** The room whose session a clear was asked for, while the dialog asks. */
  const [clearTarget, setClearTarget] = useState("");
  const [dialog, setDialog] = useState<DialogKind>("none");
  /** The backup document a restore was asked for: what the review dialog shows before it runs. */
  const [restoreDocument, setRestoreDocument] = useState<NdmspcRoomBackup | null>(null);
  /** What the router answered for it, once it has; `null` until then. */
  const [restoreResult, setRestoreResult] = useState<NdmspcRoomRestoreResult | null>(null);
  /** Whether the restore has been started, so a stale error is not shown as its outcome. */
  const [restoreStarted, setRestoreStarted] = useState(false);
  /** Whether the router's own panel (cluster capacity) is open; it reads the cluster while it is. */
  const [showRouter, setShowRouter] = useState(false);
  /** Whether the usage statistics section is open above the list. */
  const [showStats, setShowStats] = useState(false);
  /** Admin-only list filter; starts on the admin's own rooms. Ignored for everybody else. */
  const [roomScope, setRoomScope] = useState<RoomScope>("mine");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const now = useNow(rooms.rooms.length > 0);
  // Side by side the two panes are separated by a draggable divider, whose position is remembered
  // between reloads; a phone stacks them instead, and never mounts the split at all.
  const wide = useIsWide();
  const split = useDefaultLayout({ id: SPLIT_ID, storage: splitStorage });
  // The list as the table and the pane should read it, which is the router's list with the room
  // somebody just went into held as active until the router agrees (see usedRooms). That marker
  // lives on the service, not here: entering a room unmounts this view, and this is read again when
  // the app comes back - which is the moment it matters.
  const allRooms = usedRooms(rooms.rooms, rooms.justUsed, now);
  const identities = new Set(identifiers.map((identity) => identity.toLowerCase()));
  const ownedByViewer = (room: NdmspcRoomInfo) => {
    const roomOwner = (room.owner ?? "").toLowerCase();
    return roomOwner !== "" && identities.has(roomOwner);
  };
  const shownRooms = admin
    ? previewAsUser || roomScope === "mine"
      ? allRooms.filter(ownedByViewer)
      : allRooms.filter((room) => !ownedByViewer(room))
    : allRooms;

  const count = shownRooms.length;

  // What a delete-several would act on: the ticks that are still rooms. One that has gone - deleted here,
  // swept by the router, or taken by somebody else - is not counted, and not offered for deletion again.
  const checkedRooms = useMemo(
    () => checked.filter((id) => shownRooms.some((room) => room.room === id)),
    [checked, shownRooms],
  );
  const toggleRoom = (room: string, on: boolean) =>
    setChecked((previous) => (on ? [...previous, room] : previous.filter((one) => one !== room)));
  const toggleAll = (on: boolean) => setChecked(on ? shownRooms.map((room) => room.room) : []);

  /**
   * The rings on Create: a beat after the view finds itself empty, then a few seconds of them, then
   * quiet. The beat matters — a ring that fires the instant the view paints reads as a glitch rather
   * than an invitation — and they do not run for as long as the list stays empty: the pulse is an
   * invitation, not a state. A list that fills and empties again pulses again.
   */
  const nothingToShow = count === 0 && rooms.connected && dialog === "none";
  const showWaves = useAttentionPulse(nothingToShow, WAVE_MS, WAVE_DELAY_MS);
  // Which row that is: the room the selection names, or the first one when it names none (a fresh
  // view) or names a room the list no longer holds (one that was closed or swept).
  const index =
    count === 0
      ? -1
      : Math.max(
          0,
          shownRooms.findIndex((room) => room.room === selectedRoom),
        );
  const current: NdmspcRoomInfo | null = index >= 0 ? shownRooms[index] : null;

  // The selected room's session - what a backup would store for it - is read when the selection
  // changes (and on the way in), not on every refresh: the read is a `room/backup`, which the router
  // answers by reading every room's session, so tying it to the interval would spend the router on the
  // pane. The Refresh control reads it again by hand.
  const shownRoom = current?.room ?? "";
  const readSession = rooms.readSession;
  const watchRoom = rooms.watchRoom;
  useEffect(() => {
    // Read it now, and watch it while it is the selected room: the read is what the pane shows at once,
    // and the watch is what keeps it current afterwards (the router pushes `room/<id>`).
    watchRoom(shownRoom);
    if (shownRoom !== "") void readSession(shownRoom);
  }, [readSession, watchRoom, shownRoom]);

  // Coming back to this view - the app returning from a room somebody was in - reads the list again.
  // What is on screen was read before the room was used, and the router may not have reported its pod
  // yet: asking shows what the cluster actually sees instead of waiting for the next push. With the
  // socket live the router is pushing anyway, and `watching` is a stable value, so this runs on the
  // way in and again only when a live socket is lost - which is when a poll is wanted anyway.
  const refreshWhenShown = rooms.refresh;
  const watchingWhenShown = rooms.watching;
  useEffect(() => {
    if (watchingWhenShown) return;
    void refreshWhenShown();
  }, [refreshWhenShown, watchingWhenShown]);

  const openCreate = () => {
    setNotice("");
    // Creating never opens the usage panel; close it if it was left open.
    setShowStats(false);
    setDialog("create");
  };

  // Select the room a create just made, so the pane shows what was created instead of leaving the
  // selection where it was. Selecting by id means it lands on the row as soon as the refreshed list
  // holds it - the router registers a room before it is ready, so it is there as "preparing".
  // `profile` here is the pod size the dialog offered, which is what the room is created at; the auth
  // profile of the same name belongs to the caller, not the room.
  const create = (room: string, profile: string, config: NdmspcRoomConfig | null) => {
    setDialog("none");
    setNotice("");
    // A create closes every dialog, including a usage panel that may have been open behind it.
    setShowStats(false);
    // A create with no config is a plain create. With one it is an import: the router makes the room
    // carrying the config's session - replacing a room of that id that is already there - which is
    // the same operation the Import button runs.
    const created =
      config === null
        ? rooms.open(room, profile)
        : rooms.importRoom(room, config, profile).then((result) => result?.room ?? "");
    // The id the router answered with is the room's own (`alice-mine` for the `mine` alice asked
    // for), and it is what the row is listed as - so it is what gets selected.
    void created.then((id) => {
      // The result lands after the dialog closed; keep the usage panel closed for the whole create.
      setShowStats(false);
      if (id !== "") setSelectedRoom(id);
    });
  };

  /** Asks to delete these rooms: the confirmation names them, and `remove` does the rest. */
  const askDelete = (targets: readonly string[]) => {
    setNotice("");
    setDeleteTargets(targets);
    setDialog("delete");
  };

  /**
   * Deletes what the dialog asked about. They go one at a time (the service does that), and whatever
   * would not go is said in the footer rather than swallowed: a batch that half-succeeded is not a
   * failure, but it is not silence either.
   */
  const remove = () => {
    const targets = deleteTargets;
    setDialog("none");
    setNotice("");
    void rooms.closeMany(targets).then((report) => {
      setChecked([]);
      if (report.failed.length > 0) {
        setNotice(
          `Could not delete ${report.failed.map((one) => `${one.room} (${one.error})`).join(", ")}`,
        );
      }
    });
  };

  /** Asks to change these rooms at once: the dialog takes their size, their image and the rooms in use. */
  const askEdit = (targets: readonly string[]) => {
    setNotice("");
    setEditTargets(targets);
    setEditResult(null);
    setDialog("editMany");
  };

  /**
   * Applies the dialog's change to the rooms it included. The dialog stays open while the batch runs and
   * shows what became of each room, so nothing here closes it: a batch of rolls is the slow action of
   * this view, and the outcome belongs where the choice was made.
   */
  const applyEdit = (change: NdmspcRoomChange, included: readonly string[], force: boolean) => {
    setNotice("");
    setEditResult(null);
    // Kept on the browser too, for a router that does not carry `autoUpdate` on the room yet: the same
    // thing `updateImage` does for a single room.
    if (change.autoUpdate !== undefined) {
      for (const room of included) setRoomAutoUpdate(room, change.autoUpdate);
    }
    void rooms.applyMany(included, change, { force }).then(setEditResult);
  };

  /** Closes the bulk edit. The rooms have been changed, so the ticks it was asked for go with it. */
  const closeEdit = () => {
    setDialog("none");
    setEditTargets([]);
    setEditResult(null);
    setChecked([]);
  };

  /** Asks to forget a room's stored session, so entering it starts empty: the confirmation says so. */
  const askClear = (room: string) => {
    setNotice("");
    setClearTarget(room);
    setDialog("clear");
  };

  /** Forgets the session the dialog asked about, and shows why if the router would not. */
  const clearSession = () => {
    const room = clearTarget;
    setDialog("none");
    setNotice("");
    void rooms.clearSession(room).then(() => {
      if (rooms.error !== "") setNotice(`Could not clear the session of ${room} (${rooms.error})`);
    });
  };

  /**
   * Rolls the selected room onto a tag or a full image it has run. The dialog owns the version choice
   * and the in-use confirm-and-force; this only hands its outcome back.
   */
  const updateImage = (
    target: { tag?: string; image?: string },
    force: boolean,
    follow: boolean,
  ) => {
    if (current === null)
      return Promise.resolve({ ok: false, code: "", error: "No room selected." });
    setNotice("");
    // The choice about the room's image travels with the roll: the router keeps it **on the room** (see
    // `room/upgrade`'s `autoUpdate`), so every browser and every person that opens it sees the same lock.
    // The browser keeps it too, for a router that does not carry the field yet.
    setRoomAutoUpdate(current.room, follow);
    return rooms.upgrade(current.room, target, { force, autoUpdate: follow });
  };

  /**
   * The room whose entry is waiting on the update question, and the roll that answers it.
   *
   * Asked at the Enter button, which is what keeps an idle room from being loaded first: rolling replaces
   * the Service's revision while the room still has no pod, so nobody ever wakes the old revision to be
   * told it is outdated. The roll happens here; the entry follows it.
   */
  const [askUpdate, setAskUpdate] = useState<{
    apiUrl: string;
    entry: NdmspcRoomEntry;
    room: NdmspcRoomInfo;
  } | null>(null);
  const updateThenEnter = (apiUrl: string, entry: NdmspcRoomEntry, room: NdmspcRoomInfo): void => {
    setAskUpdate(null);
    setNotice(`updating ${room.room} to ${rooms.currentTag} before entering…`);
    // Named for the view that opens next: the room waking on the new version is what the tools pane shows a
    // moment later, and this is the only place that knows a roll happened at all.
    noteRoomUpdated(rooms.currentTag ?? "");
    void rooms.upgrade(room.room, {}, { wait: true }).then((result) => {
      // A room that would not roll is still entered - whoever asked for it is standing there - and the
      // notice says what happened rather than leaving them with a room that quietly stayed put.
      if (!result.ok) setNotice(result.error);
      onEnterRoom?.(apiUrl, entry);
    });
  };

  // The selected room's version history, loaded when the update dialog opens. Stabilised by room id (and
  // the service's stable `versions`) so the dialog's effect does not refetch on every parent render.
  const selectedRoomId = current?.room ?? "";
  const readVersions = rooms.versions;
  const getVersions = useCallback(
    () => (selectedRoomId === "" ? Promise.resolve([]) : readVersions(selectedRoomId)),
    [selectedRoomId, readVersions],
  );

  const backup = () => {
    setNotice("");
    void rooms.backup().then((document) => {
      if (document !== null) downloadJson(`ndmspc-rooms-${dateStamp()}.json`, document);
    });
  };

  /**
   * Reads a backup file and opens the review on it. A restore creates rooms, so what the document
   * holds is shown - and confirmed - before anything is created, rather than after.
   */
  const restore = (file: File) => {
    setNotice("");
    void file
      .text()
      .then((text) => {
        const parsed = JSON.parse(text) as NdmspcRoomBackup;
        if (!Array.isArray(parsed.rooms)) {
          setNotice("That file is not a room backup (no rooms array).");
          return;
        }
        if (parsed.rooms.length === 0) {
          setNotice("That backup names no rooms.");
          return;
        }
        setRestoreDocument(parsed);
        setRestoreResult(null);
        setRestoreStarted(false);
        setDialog("restore");
      })
      .catch(() => {
        setNotice("Could not read that file as a room backup.");
      });
  };

  /**
   * Runs the restore the dialog is showing, and keeps its outcome for the dialog to report.
   * `replace` is the dialog's choice: the rooms the document names that the router already has are
   * deleted first, so the document's session is what they come back holding.
   */
  const confirmRestore = (replace: boolean) => {
    if (restoreDocument === null) return;
    setRestoreStarted(true);
    void rooms.restore(restoreDocument, { replace }).then(setRestoreResult);
  };

  /**
   * Writes the selected room's configuration to a file: the file it opened, the steps that were run,
   * its size and what is on screen. Nothing in it is about the room, so it is what you hand to somebody
   * else - they import it into a room of their own.
   */
  const exportRoom = (room: string) => {
    setNotice("");
    void rooms.exportRoom(room).then((config) => {
      if (config !== null) downloadJson(`ndmspc-room-${room}-${dateStamp()}.json`, config);
    });
  };

  /**
   * Enters a room: what a row's Enter (and the walkthrough) does. Entering opens the room, so it is in
   * use from here on - the list is told, so the row reads active while the cluster catches up. An idle
   * room behind the deployment is rolled onto it first when the room follows the deployment (see
   * `needsUpdateOnEntry`); a locked room is left on the revision it runs.
   */
  const enterRoom = (apiUrl: string, entry: NdmspcRoomEntry) => {
    // Entering a room is asking for that room: select its row first, so the pane is on it before the
    // room takes over - and so the view comes back with the same row selected (see the initializer of
    // `selectedRoom` and the `justUsed` marker).
    setSelectedRoom(entry.id);
    // Entering consumes the inspector's "enter when active" intent, whichever path got here.
    setEnterWhenActive("");
    const room = shownRooms.find((one) => one.room === entry.id);
    // A room still starting is not in use yet: the click opens its page and waits, but the row must
    // keep saying preparing/waiting until the router reports the pod - not read active from the click.
    const starting =
      room !== undefined &&
      (room.preparing || room.state === "pending" || room.wakeWaiting === true);
    if (!starting) rooms.markUsed(entry.id);
    if (
      room === undefined ||
      !needsUpdateOnEntry(room, { image: rooms.currentImage, tag: rooms.currentTag })
    ) {
      onEnterRoom?.(apiUrl, entry);
      return;
    }
    setAskUpdate({ apiUrl, entry, room });
  };

  /** A row's Enter: the same entry path, with that room's read-write link. */
  const enterRow = (room: NdmspcRoomInfo) => {
    const access = room.access;
    const apiUrl = roomServingUrl(baseUrl, room.room, access ? access.rw : "");
    enterRoom(apiUrl, {
      id: room.room,
      name: room.name,
      level: access ? "rw" : null,
      access,
      ...(room.image === undefined || room.image === "" ? {} : { image: room.image }),
    });
  };

  // Keep the latest entry callback in a ref: the effect below should react to the list, not re-run
  // because a handler was rebuilt on every render.
  const enterRowRef = useRef(enterRow);
  // Refreshing the ref is the point of this effect: it must track the handler rebuilt each render,
  // while the opening effect below reacts only to the list and the queued room.
  useEffect(() => {
    enterRowRef.current = enterRow;
  }, [enterRow]);

  // The inspector's "enter when active" option. A preparing/waiting room opens once the router says
  // it is active; an idle room that cannot start yet opens once capacity frees (entering it then is
  // what wakes it). `enterRoom` clears the intent, so this fires once.
  useEffect(() => {
    if (enterWhenActive === "") return;
    const room = shownRooms.find((one) => one.room === enterWhenActive);
    if (room === undefined) return;
    const canOpen =
      room.active === true ||
      (!room.preparing && room.ready && room.state === "ready" && room.wakeable !== false);
    if (!canOpen) return;
    // Deferred: opening the room updates this view's state, and the effect must not do that while it
    // is still synchronising with the list.
    const timer = window.setTimeout(() => enterRowRef.current(room), 0);
    return () => window.clearTimeout(timer);
  }, [enterWhenActive, shownRooms]);

  const message = notice !== "" ? notice : rooms.error !== "" ? rooms.error : rooms.message;

  // Defined once and placed by the branch below: side by side they are two panels of the split, and
  // stacked on a phone they are the two halves of the column.
  const table = (
    <RoomTable
      rooms={shownRooms}
      justUsedRoom={rooms.justUsed === null ? "" : rooms.justUsed.room}
      selected={index}
      now={now}
      ttl={rooms.ttl}
      currentTag={rooms.currentTag ?? ""}
      showOwner={showOwner}
      checked={checkedRooms}
      onCheck={toggleRoom}
      onCheckAll={toggleAll}
      onSelect={(next) => {
        setNotice("");
        setSelectedRoom(shownRooms[next]?.room ?? "");
      }}
      busy={rooms.busy}
      onEnter={enterRow}
      onDelete={(room) => askDelete([room.room])}
    />
  );

  // The inspector repeats the room's actions beside its details, so a selected room is one pane's worth
  // of work: the table's row keeps Enter and delete, the rest of the actions live here.
  const detail = (
    <RoomDetail
      room={current}
      baseUrl={baseUrl}
      session={rooms.sessionRoom === shownRoom ? rooms.session : undefined}
      now={now}
      ttl={rooms.ttl}
      busy={rooms.busy}
      showOwner={showOwner}
      enterWhenActive={current !== null && enterWhenActive === current.room}
      onEnterWhenActiveChange={(on) => {
        setEnterWhenActive(on && current !== null ? current.room : "");
      }}
      onEnter={enterRoom}
      onDelete={() => {
        if (current === null) return;
        askDelete([current.room]);
      }}
      onExport={() => {
        if (current !== null) exportRoom(current.room);
      }}
      onEdit={() => {
        setNotice("");
        setDialog("edit");
      }}
      onUpdate={() => {
        setNotice("");
        setDialog("update");
      }}
      onClearSession={() => {
        if (current === null) return;
        askClear(current.room);
      }}
    />
  );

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
          <h1 className="flex items-center gap-1.5 text-sm font-semibold">
            <Server className="h-4 w-4 text-primary" />
            {title}
          </h1>
          {/* The panel hangs off the status button itself: what the view is talking to is explained
              where it says whether it is talking to anything. */}
          <div className="relative" data-tour="rooms-connection">
            <ConnectionDot
              connected={rooms.connected}
              expanded={showRouter}
              onClick={() => setShowRouter((wasOpen) => !wasOpen)}
            />
            {showRouter ? (
              <RoomRouterPanel
                capacity={rooms.capacity}
                profiles={rooms.profiles}
                error={rooms.capacityError}
                refreshSeconds={rooms.refreshIntervalSeconds}
                onRefresh={rooms.refreshCapacity}
                onClose={() => setShowRouter(false)}
              />
            ) : null}
          </div>
          {/* How the list keeps up: the router's push, the interval, or only the Refresh control. */}
          <span
            className="text-[11px] text-muted-foreground"
            title="Pushed by the router while live; otherwise refreshed on its own - faster while a room is being created - or only when refreshed by hand"
          >
            {listStateLabel(rooms.connected, rooms.watching, rooms.refreshIntervalSeconds)}
          </span>
          <span className="text-[11px] text-muted-foreground">{count} room(s)</span>
          {adminView ? <AdminBadge owner={owner} /> : null}
          {owner !== "" && !adminView ? (
            // Which rooms these are: a view of one's own rooms has to say so, or the ones it leaves
            // out look like they are missing.
            <span className="max-w-40 truncate text-[11px] text-muted-foreground" title={owner}>
              yours: {owner}
            </span>
          ) : null}
          {/* The two things a first-time visitor wants are offered by the app's own toolbar - the help
              that proposes this view's tour, and the header above this list. So the bar carries the room
              a person makes next, and nothing that would say the same thing twice. It keeps the bar's own
              colour — the rings below are what catch the eye, and only for the first few seconds after the
              view finds itself empty. */}
          <span className="relative inline-flex">
            {showWaves ? (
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
            <ToolbarButton
              icon={<Plus className="h-3.5 w-3.5" />}
              label="Create"
              disabled={rooms.busy || guest}
              tour="rooms-create"
              onClick={openCreate}
            />
          </span>
          {rooms.busy ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {rooms.busyLabel}
            </span>
          ) : rooms.watching ? null : (
            // While the list is pushed there is no "last polled" to report: the chip beside this
            // already says the list is live.
            <span className="text-[11px] text-muted-foreground">
              {rooms.lastUpdated !== "" ? `updated ${rooms.lastUpdated}` : "loading…"}
            </span>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            {admin ? (
              // Preview the standard-user view: own rooms only, no owner column, no Usage.
              <ToolbarButton
                icon={
                  previewAsUser ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <UserRound className="h-3.5 w-3.5" />
                  )
                }
                label={previewAsUser ? "Admin view" : "User view"}
                onClick={() => {
                  setPreviewAsUser((wasUser) => !wasUser);
                  setShowStats(false);
                }}
              />
            ) : null}
            {adminView ? (
              // An admin sees every room; this is how they narrow the list back to their own or to
              // somebody else's without losing the owner column.
              <div
                className="flex items-center rounded-md border border-border bg-background p-0.5"
                role="group"
                aria-label="Which rooms to list"
              >
                {ROOM_SCOPES.map((scope) => (
                  <button
                    key={scope.value}
                    type="button"
                    aria-pressed={roomScope === scope.value}
                    title={scope.title}
                    onClick={() => setRoomScope(scope.value)}
                    className={cn(
                      "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                      roomScope === scope.value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>
            ) : null}
            {/* Usage is there for everyone: an admin sees every user, anybody else their own
                numbers - and a view with no identity at all falls back to the aggregate. */}
            <ToolbarButton
              icon={<BarChart3 className="h-3.5 w-3.5" />}
              label="Usage"
              onClick={() => setShowStats((wasOpen) => !wasOpen)}
            />
            <ToolbarButton
              icon={<RotateCw className="h-3.5 w-3.5" />}
              label="Refresh"
              disabled={rooms.busy}
              onClick={() => {
                void rooms.refresh();
                if (shownRoom !== "") void rooms.readSession(shownRoom);
              }}
            />
            {/* What the table's ticks are for. They appear only while something is ticked, so the bar
                says nothing about editing or deleting when there is nothing to act on. */}
            {checkedRooms.length === 0 ? null : (
              <>
                <ToolbarButton
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  label={
                    checkedRooms.length === 1 ? "Edit room" : `Edit ${checkedRooms.length} rooms`
                  }
                  disabled={rooms.busy || guest}
                  onClick={() => askEdit(checkedRooms)}
                />
                <ToolbarButton
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  label={
                    checkedRooms.length === 1
                      ? "Delete room"
                      : `Delete ${checkedRooms.length} rooms`
                  }
                  variant="destructive"
                  disabled={rooms.busy}
                  onClick={() => askDelete(checkedRooms)}
                />
                <ToolbarButton
                  icon={<X className="h-3.5 w-3.5" />}
                  label="Clear"
                  disabled={rooms.busy}
                  onClick={() => setChecked([])}
                />
              </>
            )}
            <ToolbarButton
              icon={<Upload className="h-3.5 w-3.5" />}
              label="Restore"
              disabled={rooms.busy}
              onClick={() => fileInputRef.current?.click()}
            />
            <ToolbarButton
              icon={<Download className="h-3.5 w-3.5" />}
              label="Backup"
              disabled={rooms.busy}
              onClick={backup}
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) restore(file);
              event.target.value = "";
            }}
          />
        </header>

        {wide ? (
          // Side by side: the divider between the two panes is the drag target, and its position is
          // what `useDefaultLayout` remembers. The table starts at a little over half.
          <ResizablePanelGroup
            orientation="horizontal"
            defaultLayout={split.defaultLayout}
            onLayoutChanged={split.onLayoutChanged}
            className="min-h-0 flex-1"
          >
            <ResizablePanel id="rooms-table" defaultSize="55" minSize="25">
              {table}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel id="rooms-detail" minSize="25">
              {detail}
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          // A phone stacks the two panes: the list on top, and the detail capped below it so each
          // keeps a share of the height and scrolls on its own.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1">{table}</div>
            <div className="min-h-0 max-h-[50%] border-t border-border">{detail}</div>
          </div>
        )}

        <footer className="border-t border-border px-3 py-1.5">
          <p
            className={cn(
              "truncate text-xs",
              notice !== "" || rooms.error !== "" ? "text-destructive" : "text-muted-foreground",
            )}
            title={message}
          >
            {message}
          </p>
        </footer>

        {/* The router's usage statistics: read only while the dialog is open, so the view costs
            nothing when nobody is looking at it. An admin is shown everyone; anybody else is shown
            their own sessions and rooms, which the router scopes for them. */}
        {showStats ? (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) setShowStats(false);
            }}
          >
            <DialogContent className="flex h-[80vh] w-[80vw] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 sm:max-w-none">
              <DialogHeader className="border-b border-border px-4 py-3">
                <DialogTitle>{adminView || owner === "" ? "Usage" : "My usage"}</DialogTitle>
                <DialogDescription className="text-xs">
                  {adminView
                    ? "What the room router recorded about rooms and the people using them."
                    : owner === ""
                      ? "What the room router recorded. Sign in to see your own usage."
                      : "What the room router recorded about you."}
                </DialogDescription>
              </DialogHeader>
              <div className="min-h-0 flex-1 overflow-auto p-4">
                <NdmspcStats
                  variant="page"
                  showTitle={false}
                  baseUrl={baseUrl}
                  getAuthHeaders={getAuthHeaders ?? auth?.getAuthHeaders}
                  admin={adminView ? true : owner === "" ? undefined : false}
                  scope={adminView ? "all" : owner === "" ? undefined : "me"}
                  owner={owner}
                  ownerEmail={email}
                />
              </div>
            </DialogContent>
          </Dialog>
        ) : null}

        {dialog === "create" ? (
          <CreateRoomDialog
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            profiles={rooms.profiles}
            defaultProfile={rooms.defaultProfile}
            onSubmit={create}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {/* Editing a room that exists: the same dialog with its id fixed and its size preselected. What
            it saves is what a create does — `create` applies the size to the room itself, and imports a
            config into it — so a size change rolls the room onto a new revision and it comes back with
            its session. */}
        {dialog === "edit" && current !== null ? (
          <CreateRoomDialog
            room={current.room}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            profiles={rooms.profiles}
            defaultProfile={current.profile}
            onSubmit={create}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {dialog === "delete" && deleteTargets.length > 0 ? (
          <ConfirmCloseDialog
            rooms={deleteTargets}
            // A room still being created is the one whose deletion has a consequence worth saying: the
            // router cancels that creation with it.
            preparing={deleteTargets.some(
              (id) => shownRooms.find((room) => room.room === id)?.preparing === true,
            )}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            onConfirm={remove}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {dialog === "clear" && clearTarget !== "" ? (
          <ConfirmClearSessionDialog
            room={clearTarget}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            onConfirm={clearSession}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {dialog === "restore" && restoreDocument !== null ? (
          <RestoreRoomsDialog
            document={restoreDocument}
            existing={rooms.rooms.map((room) => room.room)}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            result={restoreResult}
            error={restoreStarted && restoreResult === null ? rooms.error : ""}
            onRestore={confirmRestore}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {/* The update question, asked at Enter (see `onEnter`). The room is idle, so the two answers are
            genuinely different: updating first rolls a room nobody has woken and then opens it on the new
            version, while entering as it is wakes the revision the deployment has moved past. */}
        <Dialog
          open={askUpdate !== null}
          onOpenChange={(next) => {
            if (!next) setAskUpdate(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>A newer version of this room is available</DialogTitle>
              <DialogDescription>
                {askUpdate === null ? "" : `${askUpdate.room.room} runs `}
                {askUpdate?.room.imageTag === undefined || askUpdate.room.imageTag === ""
                  ? "an older revision"
                  : askUpdate.room.imageTag}
                {" and the deployment is on "}
                {rooms.currentTag === undefined || rooms.currentTag === ""
                  ? "a newer one"
                  : rooms.currentTag}
                {
                  ". The room is idle, so updating it first does not cost a wake-up: it is rolled and then "
                }
                {"opened on the new version."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAskUpdate(null)}>
                Enter on this revision
              </Button>
              <Button
                disabled={rooms.busy}
                onClick={() => {
                  if (askUpdate === null) return;
                  updateThenEnter(askUpdate.apiUrl, askUpdate.entry, askUpdate.room);
                }}
              >
                Update and enter
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {dialog === "update" && current !== null ? (
          <UpdateRoomDialog
            room={current.room}
            currentTag={current.imageTag}
            currentImage={current.image}
            tags={rooms.imageTags ?? []}
            currentDeploymentTag={rooms.currentTag}
            busy={rooms.busy}
            {...(versionRows === undefined ? {} : { versionRows })}
            busyLabel={rooms.busyLabel}
            follows={roomAutoUpdate(current.room)}
            inUse={current.active === true || rooms.justUsed?.room === current.room}
            getVersions={getVersions}
            onUpgrade={updateImage}
            onClose={() => setDialog("none")}
          />
        ) : null}

        {/* Changing the ticked rooms at once: the fields the pane's Edit and Update lead to, applied to
            every one of them, with what became of each room reported where the choice was made. */}
        {dialog === "editMany" && editTargets.length > 0 ? (
          <EditRoomsDialog
            rooms={editTargets.flatMap((id) => {
              const room = shownRooms.find((one) => one.room === id);
              // A room that has gone since it was ticked is not one to change.
              return room === undefined
                ? []
                : [
                    {
                      room: id,
                      profile: room.profile,
                      imageTag: room.imageTag,
                      // Somebody is in it, or this view just entered it: the rule the pane's update
                      // dialog uses, so the two cannot disagree about which rooms are in use.
                      inUse: room.active === true || rooms.justUsed?.room === id,
                    },
                  ];
            })}
            profiles={rooms.profiles}
            tags={rooms.imageTags ?? []}
            currentDeploymentTag={rooms.currentTag}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            result={editResult}
            onApply={applyEdit}
            onClose={closeEdit}
          />
        ) : null}

        {/* Clicking anywhere else closes the panel, which hangs off the status button itself (see
            the header): this is only the overlay behind it. */}
        {showRouter ? (
          <div
            className="absolute inset-0 z-30"
            onClick={() => setShowRouter(false)}
            aria-hidden="true"
          />
        ) : null}
      </div>
    </TooltipProvider>
  );
}

/**
 * The badge for a view the router answered as an admin: the counterpart of the `yours:` hint, since
 * an admin is shown every room rather than only its own. The router is what decided it (its
 * `NDMSPC_ROOM_ADMINS`), so the tooltip says so rather than repeating the list.
 */
function AdminBadge({ owner }: { owner: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground" />
        }
      >
        <ShieldCheck className="h-3 w-3" />
        admin
      </TooltipTrigger>
      <TooltipContent>
        {owner === ""
          ? "Every room is listed, not only your own."
          : `${owner} is in NDMSPC_ROOM_ADMINS, so every room is listed - not only your own.`}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The view's connection status, and the way into the router's own panel: the room view opens its
 * server info from the same place, so a status that says whether this view is live is also where
 * what the view is talking to is explained.
 */
function ConnectionDot({
  connected,
  expanded,
  onClick,
}: {
  connected: boolean;
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      title="Cluster capacity"
      className={cn(
        "inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] transition-colors hover:bg-muted/60",
        connected ? "text-emerald-600" : "text-destructive",
      )}
    >
      <span
        className={cn("h-2 w-2 rounded-full", connected ? "bg-emerald-500" : "bg-destructive")}
      />
      {connected ? "connected" : "disconnected"}
    </button>
  );
}

function ToolbarButton({
  icon,
  label,
  disabled = false,
  tour,
  variant = "outline",
  onClick,
}: {
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  /** `data-tour` anchor, so the tutorial can point at this control. */
  tour?: string;
  /** `destructive` for one that removes something, so it does not look like the rest of the bar. */
  variant?: "outline" | "destructive";
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      {...(tour === undefined ? {} : { "data-tour": tour })}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

/** One word for how the list keeps up: the router's push, the interval, or only the Refresh control. */
function listStateLabel(connected: boolean, watching: boolean, refreshSeconds: number): string {
  if (!connected) return "offline";
  if (watching) return "live";
  return refreshSeconds > 0 ? "polling" : "manual";
}

/**
 * Re-renders once a second so the "seen" ages stay accurate; only mounted while
 * there is at least one room, so no timer runs for an empty list.
 */
function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);

  return now;
}

/**
 * Where the table/detail split is remembered between reloads. `react-resizable-panels` would default
 * to `localStorage` itself, but reading it throws where storage is blocked (a private window, a
 * sandboxed frame) — and a split that cannot be remembered is not worth a crash over.
 */
const splitStorage: LayoutStorage = {
  getItem: (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage unavailable: the split just does not outlive the reload.
    }
  },
};

/** Identifies the remembered split layout, so it survives a reload of the room view. */
const SPLIT_ID = "ndmspc-rooms-split";

/** Below this width the two panes stack and there is nothing to drag. Matches Tailwind's `md`. */
const WIDE_QUERY = "(min-width: 768px)";

/** Whether the viewport is wide enough for the table and the detail pane to sit side by side. */
function useIsWide(): boolean {
  const [wide, setWide] = useState(
    () => typeof window !== "undefined" && window.matchMedia(WIDE_QUERY).matches,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return wide;
}

/** Local timestamp for a backup filename, e.g. `20260922-1430`. */
function dateStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
}

/** How long the room somebody just came back from keeps reading as in use. */
const JUST_USED_MS = 60_000;

/**
 * The router's list, with the room somebody just came back from held as active.
 *
 * A row says `active` when the cluster reports a running pod, and the cluster takes seconds to report
 * the one a room starts when it is opened - so a room you were just in reads `idle` in the meantime,
 * which is the one moment it is certainly not. Entering a room opens it, so treating it as in use
 * until the router agrees is what the truth is about to be. The marker is dropped as soon as the
 * router reports a pod for that room, when the room leaves the list, or after a minute, whichever
 * comes first - long enough for a pod to be reported, short enough not to outlive the visit by much.
 */
function usedRooms(
  rooms: NdmspcRoomInfo[],
  justUsed: { room: string; at: number } | null,
  now: number,
): NdmspcRoomInfo[] {
  if (justUsed === null || now - justUsed.at > JUST_USED_MS) return rooms;
  return rooms.map((room) =>
    room.room === justUsed.room && !room.active
      ? { ...room, active: true, replicas: Math.max(room.replicas, 1) }
      : room,
  );
}
