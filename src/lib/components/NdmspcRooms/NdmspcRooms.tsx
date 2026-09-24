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
  Download,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useNdmspcRooms } from "../../react/useNdmspcRooms";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import type {
  NdmspcRoomBackup,
  NdmspcRoomEntry,
  NdmspcRoomInfo,
  NdmspcRoomRestoreResult,
  NdmspcRoomViewer,
} from "../../rooms/types";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { ConfirmCloseDialog, CreateRoomDialog, RestoreRoomsDialog } from "./dialogs";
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
  /** Seconds between automatic refreshes (`0` = manual only). Defaults to `5`. */
  refreshSeconds?: number;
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

type DialogKind = "none" | "create" | "delete" | "restore";

export default function NdmspcRooms({
  baseUrl = "",
  refreshSeconds,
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
  // Stable, so pushing it into the service does not restart its polling on every render.
  const viewer = useMemo<NdmspcRoomViewer>(
    () => ({ owner, email, admin: configuredAdmin }),
    [owner, email, configuredAdmin],
  );

  const rooms = useNdmspcRooms({
    baseUrl,
    refreshSeconds,
    getAuthHeaders: getAuthHeaders ?? auth?.getAuthHeaders,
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
  // The owner of each room is worth showing whenever the view holds rooms that may not be its own.
  const showOwner = admin || owner === "";

  const [selected, setSelected] = useState(0);
  const [dialog, setDialog] = useState<DialogKind>("none");
  /** The backup document a restore was asked for: what the review dialog shows before it runs. */
  const [restoreDocument, setRestoreDocument] = useState<NdmspcRoomBackup | null>(null);
  /** What the router answered for it, once it has; `null` until then. */
  const [restoreResult, setRestoreResult] = useState<NdmspcRoomRestoreResult | null>(null);
  /** Whether the restore has been started, so a stale error is not shown as its outcome. */
  const [restoreStarted, setRestoreStarted] = useState(false);
  /** Whether the router's own panel (cluster capacity) is open; it reads the cluster while it is. */
  const [showRouter, setShowRouter] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const count = rooms.rooms.length;
  const index = count === 0 ? -1 : Math.min(selected, count - 1);
  const current: NdmspcRoomInfo | null = index >= 0 && index < count ? rooms.rooms[index] : null;

  const now = useNow(count > 0);

  // The selected room's session - what a backup would store for it - is read with the list, so the
  // pane shows it as soon as a room is selected and keeps up with the room afterwards, rather than
  // waiting for someone to press refresh. `lastUpdated` is the list's own heartbeat, and `readSession`
  // is stable, so this runs once per refresh and per selection change.
  const selectedRoom = current?.room ?? "";
  const readSession = rooms.readSession;
  const lastUpdated = rooms.lastUpdated;
  useEffect(() => {
    if (selectedRoom === "") return;
    void readSession(selectedRoom);
  }, [readSession, selectedRoom, lastUpdated]);

  const openCreate = () => {
    setNotice("");
    setDialog("create");
  };

  // `profile` here is the pod size the dialog offered, which is what the room is created at; the
  // auth profile of the same name belongs to the caller, not the room.
  const create = (room: string, profile: string) => {
    setDialog("none");
    setNotice("");
    void rooms.open(room, profile);
  };

  const remove = () => {
    if (current === null) return;
    setDialog("none");
    setNotice("");
    void rooms.close(current.room);
  };

  const showStatus = () => {
    if (current === null) return;
    setNotice("");
    void rooms.status(current.room);
  };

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

  const message = notice !== "" ? notice : rooms.error !== "" ? rooms.error : rooms.message;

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
          <div className="relative">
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
          {/* These two drive the polling loop - the info - not a room, so they sit
              with the connection status instead of the room actions on the right. */}
          <div className="flex items-center gap-1">
            <IconButton
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              label="Refresh"
              disabled={rooms.busy}
              onClick={() => {
                setNotice("");
                void rooms.refresh();
              }}
            />
            <IconButton
              icon={
                rooms.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />
              }
              label={rooms.paused ? "Resume" : "Pause"}
              onClick={rooms.paused ? rooms.resume : rooms.pause}
            />
          </div>
          <span className="text-[11px] text-muted-foreground">{count} room(s)</span>
          {admin ? <AdminBadge owner={owner} /> : null}
          {owner !== "" && !admin ? (
            // Which rooms these are: a view of one's own rooms has to say so, or the ones it leaves
            // out look like they are missing.
            <span className="max-w-40 truncate text-[11px] text-muted-foreground" title={owner}>
              yours: {owner}
            </span>
          ) : null}
          {rooms.ttl > 0 ? (
            <span className="text-[11px] text-muted-foreground">idle TTL {rooms.ttl}s</span>
          ) : null}
          {rooms.busy ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {rooms.busyLabel}
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">
              {rooms.paused
                ? "paused"
                : rooms.lastUpdated !== ""
                  ? `updated ${rooms.lastUpdated}`
                  : "loading…"}
            </span>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <ToolbarButton
              icon={<Plus className="h-3.5 w-3.5" />}
              label="Create"
              disabled={rooms.busy}
              onClick={openCreate}
            />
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

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="min-h-0 flex-1 md:max-w-[60%]">
            <RoomTable
              rooms={rooms.rooms}
              selected={index}
              now={now}
              ttl={rooms.ttl}
              showOwner={showOwner}
              onSelect={(next) => {
                setNotice("");
                setSelected(next);
              }}
            />
          </div>
          <div className="min-h-0 border-t border-border md:flex-1 md:border-l md:border-t-0">
            <RoomDetail
              room={current}
              baseUrl={baseUrl}
              session={rooms.sessionRoom === selectedRoom ? rooms.session : undefined}
              now={now}
              ttl={rooms.ttl}
              busy={rooms.busy}
              showOwner={showOwner}
              onStatus={showStatus}
              onDelete={() => setDialog("delete")}
              onEnter={onEnterRoom}
            />
          </div>
        </div>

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

        {dialog === "create" ? (
          <CreateRoomDialog
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            profiles={rooms.profiles}
            defaultProfile={rooms.defaultProfile}
            onCreate={create}
            onClose={() => setDialog("none")}
          />
        ) : null}
        {dialog === "delete" && current !== null ? (
          <ConfirmCloseDialog
            room={current.room}
            preparing={current.preparing}
            busy={rooms.busy}
            busyLabel={rooms.busyLabel}
            onConfirm={remove}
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
  onClick,
}: {
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

/**
 * A header control with no visible text: the icon carries the meaning, the
 * tooltip and the accessible name spell it out.
 */
function IconButton({
  icon,
  label,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={disabled}
            aria-label={label}
            onClick={onClick}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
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

/** Local timestamp for a backup filename, e.g. `20260922-1430`. */
function dateStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
}
