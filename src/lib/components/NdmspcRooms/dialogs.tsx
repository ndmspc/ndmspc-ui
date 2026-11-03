/**
 * NDMSPC UI — room dialogs.
 *
 * The create-room prompt, the delete confirmation and the restore review, built on the library's
 * shadcn (Base UI) primitives. Focus trap, ESC handling, focus restore, scroll lock and the ARIA
 * wiring come from the primitive rather than being hand-rolled, and the delete confirmation is an
 * `AlertDialog` so an outside press does not dismiss it.
 */
import { Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import type { NdmspcRoomApplyReport, NdmspcRoomChange } from "../../rooms/NdmspcRoomService";
import type {
  NdmspcRoomBackup,
  NdmspcRoomConfig,
  NdmspcRoomProfile,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomVersion,
} from "../../rooms/types";
import { asConfig, parseConfig } from "./config";
import { formatAge, formatClock, profileResources, profilesBySize } from "./format";

export interface RoomFormProps {
  /**
   * The room being **edited**: set for one that already exists, whose id is then fixed. Absent to ask
   * for one — a room that is being created.
   */
  room?: string;
  busy: boolean;
  busyLabel: string;
  /**
   * The pod profiles the deployment offers, by name, with what each one grants; empty (or absent)
   * when it offers none, and then there is nothing to choose.
   */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** The profile to preselect. */
  defaultProfile?: string;
  /**
   * Called with the room id, the profile it should be at ("" when none was chosen) and the config to
   * put into it - a document a room's Export wrote, or `null` for none. On a room that exists the size
   * is applied to it (a new revision), and a config is the same operation as importing into it.
   */
  onSubmit: (room: string, profile: string, config: NdmspcRoomConfig | null) => void;
  /** What Cancel does. Omitted, there is no Cancel — a caller with its own way out. */
  onCancel?: () => void;
  /** The submit button's label. Defaults to `"Save"` when editing, `"Create"` otherwise. */
  submitLabel?: string;
}

/**
 * The room's own fields — its id, its size, and an optional config to put into it — and the button
 * that applies them. Shared, so the rooms view's create/edit dialog and the room's own settings are
 * the same form rather than two that drift apart.
 */
export function RoomForm({
  room: edited,
  busy,
  busyLabel,
  profiles,
  defaultProfile,
  onSubmit,
  onCancel,
  submitLabel,
}: RoomFormProps) {
  const editing = edited !== undefined;
  const [value, setValue] = useState(edited ?? "");
  const [chosen, setChosen] = useState(defaultProfile ?? "");
  const [config, setConfig] = useState<NdmspcRoomConfig | null>(null);
  const [configName, setConfigName] = useState("");
  const [configFailure, setConfigFailure] = useState("");
  const configInput = useRef<HTMLInputElement>(null);
  const room = editing ? (edited ?? "") : value.trim();
  const canSubmit = room !== "" && !busy;

  // Smallest first: a size list reads as a ramp, not alphabetically.
  const names = profilesBySize(profiles);
  // The choice is shown only when there is one to make: a deployment that defines no profiles gets
  // rooms whatever their own spec declares, and the dialog says nothing about size.
  const showProfiles = names.length > 0;
  const profile = showProfiles ? (chosen !== "" ? chosen : (defaultProfile ?? names[0])) : "";

  const readConfig = (file: File) => {
    setConfigFailure("");
    void file
      .text()
      .then((text) => {
        const loaded = asConfig(parseConfig(text));
        if (loaded === null) {
          setConfigFailure("That file is not a room configuration.");
          return;
        }
        setConfig(loaded);
        setConfigName(file.name);
        // The configuration's own size is offered as the choice, as it is what the room was at.
        const wanted = loaded.profile ?? "";
        if (wanted !== "" && names.includes(wanted)) setChosen(wanted);
      })
      .catch(() => {
        setConfigFailure("Could not read that file.");
      });
  };

  const clearConfig = () => {
    setConfig(null);
    setConfigName("");
    setConfigFailure("");
  };

  const submit = () => {
    if (canSubmit) onSubmit(room, profile, config);
  };

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ndmspc-room-id">Room id</Label>
        <Input
          id="ndmspc-room-id"
          autoFocus={!editing}
          value={room}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
          }}
          placeholder="my-room"
          disabled={busy || editing}
        />
      </div>

      {showProfiles ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ndmspc-room-profile">Size</Label>
          <Select
            value={profile}
            onValueChange={(next) => {
              if (next !== null) setChosen(next);
            }}
          >
            {/* The value *is* the profile's name, so the trigger shows it as it is. */}
            <SelectTrigger id="ndmspc-room-profile" aria-label="Room size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {names.map((name) => (
                <SelectItem key={name} value={name} label={name}>
                  {name}
                  {profileResources(profiles, name) !== "" ? (
                    <span className="ml-2 text-muted-foreground">
                      {profileResources(profiles, name)}
                    </span>
                  ) : null}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* What the chosen size means, spelled out: the numbers are the point of choosing. */}
          {profileResources(profiles, profile) !== "" ? (
            <p className="text-[11px] text-muted-foreground">
              {profile}: {profileResources(profiles, profile)}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* A config is optional: without one the room starts empty, which is what most creates want.
            With one the room is created carrying it - the same operation as an import, so naming a room
            that already exists replaces it. */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ndmspc-room-config">
          Config <span className="text-muted-foreground">(optional)</span>
        </Label>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            id="ndmspc-room-config"
            variant="outline"
            className="h-8 shrink-0 rounded-lg text-xs"
            disabled={busy}
            onClick={() => configInput.current?.click()}
          >
            {config === null ? "Load…" : "Change…"}
          </Button>
          {config !== null ? (
            <>
              <span className="truncate text-[11px] text-muted-foreground" title={configName}>
                {configName}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="ml-auto shrink-0"
                onClick={clearConfig}
                title="Clear the configuration"
                aria-label="Clear the configuration"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
          <input
            ref={configInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) readConfig(file);
            }}
          />
        </div>
        {configFailure !== "" ? (
          <p className="text-[11px] text-destructive">{configFailure}</p>
        ) : null}
      </div>

      {busy ? (
        <p className="text-xs text-amber-600">
          {/* The label already says what is running, so this adds only what to do about it. */}
          {busyLabel} — wait for it to finish.
        </p>
      ) : null}

      <DialogFooter>
        {onCancel === undefined ? null : (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button onClick={submit} disabled={!canSubmit}>
          {submitLabel ?? (editing ? "Save" : "Create")}
        </Button>
      </DialogFooter>
    </>
  );
}

export interface CreateRoomDialogProps {
  /** The room being **edited**: set for one that already exists, whose id is then fixed. */
  room?: string;
  busy: boolean;
  busyLabel: string;
  profiles?: Record<string, NdmspcRoomProfile>;
  defaultProfile?: string;
  onSubmit: (room: string, profile: string, config: NdmspcRoomConfig | null) => void;
  onClose: () => void;
}

/** Prompts for a room id and a size - and, optionally, a config to start it from - and creates it; or,
 *  given a room that exists, changes its size and (optionally) puts a config into it. */
export function CreateRoomDialog({
  room: edited,
  busy,
  busyLabel,
  profiles,
  defaultProfile,
  onSubmit,
  onClose,
}: CreateRoomDialogProps) {
  const editing = edited !== undefined;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent data-tour="create-room">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit the room" : "Create a room"}</DialogTitle>
          <DialogDescription>
            {editing ? (
              <>
                Change the room's size — it is applied to the room itself, which rolls onto a new
                revision and comes back with its session. A config put in here is imported into it.
              </>
            ) : (
              <>
                Give the room an id. It is created in the background and named after you, so the
                same id can be somebody else&apos;s room too; an id that already exists opens that
                room.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <RoomForm
          room={edited}
          busy={busy}
          busyLabel={busyLabel}
          profiles={profiles}
          defaultProfile={defaultProfile}
          onSubmit={onSubmit}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

export interface ConfirmCloseDialogProps {
  /** The rooms to delete: one from the detail pane, or every row the table has checked. */
  rooms: readonly string[];
  /** Whether any of them is still being created - the router cancels that creation with it. */
  preparing: boolean;
  busy: boolean;
  busyLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirms deleting a room, or several at once. */
export function ConfirmCloseDialog({
  rooms,
  preparing,
  busy,
  busyLabel,
  onConfirm,
  onClose,
}: ConfirmCloseDialogProps) {
  const canConfirm = !busy && rooms.length > 0;
  const one = rooms.length === 1;

  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {one ? "Delete a room" : `Delete ${rooms.length} rooms`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {one ? (
              <>
                Delete the room <span className="font-medium text-foreground">{rooms[0]}</span>?
              </>
            ) : (
              <>
                Delete these <span className="font-medium text-foreground">{rooms.length}</span>{" "}
                rooms, and everything in them?
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Several rooms: a count is not an answer to "which ones", so they are named - the list
            scrolls rather than growing the dialog, however many were checked. */}
        {one ? null : (
          <ul className="max-h-40 overflow-auto text-xs">
            {rooms.map((room) => (
              <li key={room} className="truncate font-medium text-foreground">
                {room}
              </li>
            ))}
          </ul>
        )}

        {/* A room can be deleted while it is still being created - the router
            cancels that creation, so say it rather than let it look ordinary. */}
        {preparing ? (
          <p className="text-xs text-amber-600">
            {one
              ? "Its creation is still running and will be cancelled."
              : "Any of them still being created has its creation cancelled."}
          </p>
        ) : null}
        {busy ? (
          <p className="text-xs text-amber-600">{busyLabel} — wait for it to finish.</p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={!canConfirm} onClick={onConfirm}>
            {one ? "Delete" : `Delete ${rooms.length}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface ConfirmClearSessionDialogProps {
  /** The room whose stored session would be forgotten. */
  room: string;
  busy: boolean;
  busyLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirms forgetting a room's stored session, so the next time it is entered it starts empty. */
export function ConfirmClearSessionDialog({
  room,
  busy,
  busyLabel,
  onConfirm,
  onClose,
}: ConfirmClearSessionDialogProps) {
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear this room&apos;s sessions</AlertDialogTitle>
          <AlertDialogDescription>
            Forget the sessions <span className="font-medium text-foreground">{room}</span> would
            restore from - the file it opened and the steps under it - so entering it starts empty.
            The room itself is not touched.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {busy ? (
          <p className="text-xs text-amber-600">{busyLabel} — wait for it to finish.</p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={onConfirm}>
            Clear sessions
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface RestoreRoomsDialogProps {
  /** The backup document that was read. */
  document: NdmspcRoomBackup;
  /** The rooms the router is tracking, by id: the ones a restore could replace. */
  existing: string[];
  /**
   * Whether the restore is running. The router creates each room and waits for its revision, so this
   * is the slow action of the whole view - minutes for a document with several rooms.
   */
  busy: boolean;
  /** What the running action is doing, for the wait to say it. */
  busyLabel: string;
  /** What the router answered, once it has; `null` while it runs, and when it failed outright. */
  result: NdmspcRoomRestoreResult | null;
  /** Why the restore failed as a whole - nothing per room to report; empty when it did not. */
  error: string;
  /** Starts the restore; `replace` says whether the rooms that already exist are deleted first. */
  onRestore: (replace: boolean) => void;
  onClose: () => void;
}

/**
 * Shows what a backup document holds and what came of restoring it.
 *
 * The point of reading it before anything happens: a restore creates rooms. The rooms it names are
 * ensured and their sessions replayed, and everything else is left as it is. A room that is already
 * there is the one choice worth making, so it is offered where its consequence is visible - deleted
 * and restored from the document, or left holding what it has. The document is a file from somewhere,
 * so seeing its rooms (whose they are, and whether a session comes back with them) is what makes it
 * worth pressing Restore.
 */
export function RestoreRoomsDialog({
  document,
  existing,
  busy,
  busyLabel,
  result,
  error,
  onRestore,
  onClose,
}: RestoreRoomsDialogProps) {
  // One reading of the clock for the whole dialog: an age that moved while it was open would only
  // make the export look newer than the file is.
  const [opened] = useState(() => Date.now());
  const count = document.rooms.length;

  // The rooms the router already tracks, of the ones the document names: the only ones a restore
  // could replace. Chosen to replace by default - restoring a backup is meant to bring it back - and
  // a room in use keeps its own session unless that is what is asked for.
  const replaceable = document.rooms
    .map((entry) => entry.room)
    .filter((room) => existing.includes(room));
  const [replace, setReplace] = useState(replaceable.length > 0);

  // What the router said about each room, by id: `restored` (or `live`, a room that was already in
  // use) or `failed` with the reason. A room it did not mention stays without an outcome.
  const outcomes = new Map<string, { entry: NdmspcRoomRestoreEntry; failed: boolean }>();
  for (const entry of result?.restored ?? []) outcomes.set(entry.room, { entry, failed: false });
  for (const entry of result?.failed ?? []) outcomes.set(entry.room, { entry, failed: true });

  const router = [document.router?.namespace, document.router?.prefix].filter(Boolean).join("/");
  const finished = result !== null || error !== "";

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Restore rooms</DialogTitle>
          <DialogDescription>
            Every room in the document is ensured and its session replayed. Rooms it does not name
            are left untouched.
          </DialogDescription>
        </DialogHeader>

        <p className="text-[11px] text-muted-foreground">
          {count} room(s)
          {document.createdAt > 0
            ? ` · exported ${formatAge(document.createdAt, opened)} (${formatClock(document.createdAt)})`
            : ""}
          {router !== "" ? ` · router ${router}` : ""}
        </p>

        {/* Only worth asking when there is something to replace: a document of rooms this router does
            not have is restored as it is, and the choice would be a no-op. */}
        {replaceable.length > 0 && !finished ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5" role="group" aria-label="Rooms that exist">
              {([true, false] as const).map((option) => (
                <Button
                  key={String(option)}
                  type="button"
                  size="sm"
                  variant={replace === option ? "default" : "outline"}
                  aria-pressed={replace === option}
                  disabled={busy}
                  onClick={() => setReplace(option)}
                >
                  {option ? "replace them" : "keep them"}
                </Button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {replace
                ? `${replaceable.length} room(s) are already there and are deleted before being restored, so the document's session is what they come back holding.`
                : `${replaceable.length} room(s) are already there and are left as they are: a room in use keeps its own session, and only the missing rooms are created.`}
            </p>
          </div>
        ) : null}

        <div className="flex max-h-72 flex-col gap-1 overflow-auto rounded border border-border/40 bg-muted/20 p-2">
          {document.rooms.map((entry) => {
            const outcome = outcomes.get(entry.room) ?? null;
            // Before it runs: which rooms this restore would delete first. After: what it did.
            const willReplace = !finished && replace && replaceable.includes(entry.room);
            return (
              <div
                key={entry.room}
                className="flex items-start justify-between gap-3 rounded bg-muted/30 px-2 py-1 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{entry.room}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {entry.owner !== undefined && entry.owner !== ""
                      ? `owner ${entry.owner} · `
                      : ""}
                    {entry.snapshot !== undefined ? "session stored" : "no session stored"}
                  </p>
                  {/* Why it failed, where the room is: a reason kept in a tooltip is a reason nobody
                      reads, and it is the only thing worth acting on in this list. */}
                  {outcome !== null && outcome.failed && outcome.entry.error !== "" ? (
                    <p
                      className="truncate text-[11px] text-destructive"
                      title={outcome.entry.error}
                    >
                      {outcome.entry.error}
                      {outcome.entry.code !== undefined && outcome.entry.code !== ""
                        ? ` (${outcome.entry.code})`
                        : ""}
                    </p>
                  ) : null}
                </div>
                {outcome === null ? (
                  willReplace ? (
                    <span className="shrink-0 text-[11px] text-amber-600">will be replaced</span>
                  ) : null
                ) : outcome.failed ? (
                  <span className="shrink-0 text-[11px] font-medium text-destructive">failed</span>
                ) : (
                  <span className="shrink-0 text-[11px] font-medium text-emerald-600">
                    {outcome.entry.session === "live" ? "live (left alone)" : "restored"}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {error !== "" ? (
          <p className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {busy ? (
          <p className="flex items-center gap-2 text-xs text-amber-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {busyLabel === "" ? "restoring rooms" : busyLabel} — each room is created and waits for
            its revision, so this takes a while.
          </p>
        ) : null}

        {!busy && result !== null ? (
          <p className="text-xs text-muted-foreground">
            Restored {result.restored.length} room(s)
            {result.failed.length > 0 ? `, ${result.failed.length} failed` : ""}.
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {finished ? "Close" : "Cancel"}
          </Button>
          {/* The action goes away once it has run: what is left to do is read the outcome. */}
          {finished ? null : (
            <Button onClick={() => onRestore(replace)} disabled={busy || count === 0}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Restore {count} room(s)
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** How many versions the update menu shows before it scrolls, unless a caller asks for another number. */
const VERSION_ROWS = 10;

/** What one version row comes to (`py-1` on `text-xs`), so the menu is sized in rows, not in pixels. */
const VERSION_ROW_PX = 25;

/** The popup's own padding, added to the rows. */
const MENU_PADDING_PX = 8;

export interface UpdateRoomDialogProps {
  /** The room being updated, by id. */
  room: string;
  /** The tag the room is on now ("" when the router has not reported one). */
  currentTag?: string;
  /** The image the room is on now ("" when the router has not reported one). */
  currentImage?: string;
  /** The tags the deployment offers (see {@link NdmspcRoomList.imageTags}); empty when it offers none. */
  tags: string[];
  /** The deployment's current tag: the upgrade target preselected when there is one. */
  currentDeploymentTag?: string;
  /** Whether an action is in flight in the view - the same flag the toolbar is disabled by. */
  busy: boolean;
  /**
   * How many versions the menu shows before it scrolls. Defaults to {@link VERSION_ROWS}: the configured
   * history plus a room's own revisions still make a long list, so it is worth capping.
   */
  versionRows?: number;
  /** What the in-flight action is doing, for the wait to say. */
  busyLabel: string;
  /**
   * The images this room has actually run (its Knative revisions), newest first - the rollback list.
   * Read when the dialog opens; a failure leaves it empty and the tags are still offered.
   */
  getVersions: () => Promise<NdmspcRoomVersion[]>;
  /** Whether this room follows the deployment's image today; the lock is what a room starts at. */
  follows?: boolean;
  /**
   * Whether somebody is in the room right now (its row reads `active`, or this view just entered it).
   *
   * Known here, the warning and the "replace anyway" belong **before** the roll rather than after a
   * refusal: the room would otherwise refuse, the prompt would appear, and the dialog would be asking a
   * question whose answer it could have had from the row - which is what made it flash in and out. A
   * refusal is still handled, for the room that woke between the row being read and the button pressed.
   */
  inUse?: boolean;
  /**
   * Rolls the room onto the chosen target (`tag` or `image`); `force` overrides the router's in-use
   * refusal, and `follow` is the choice made about the room's image in this dialog - whether it is
   * rolled onto the deployment again the next time it is entered. The result's `code` is how the dialog
   * knows a refusal it may override (`in_use`) from a failure it cannot.
   */
  onUpgrade: (
    target: { tag?: string; image?: string },
    force: boolean,
    follow: boolean,
  ) => Promise<{ ok: boolean; code: string; error: string }>;
  onClose: () => void;
}

/**
 * Picks the version a room is rolled onto: a tag the deployment offers (a newer one upgrades it, an
 * older one reverts it) or an image it has actually run (its revision history) - which is the rollback
 * list, and the only way back to a version whose tag the deployment no longer lists.
 *
 * Only this room moves - a room keeps the image it was created on until it is updated here (or another
 * deployment sets `ndmspc_room_auto_update`). A room somebody is in is refused by the router, and the
 * refusal is where the consequence is spelled out and asking again with `force` is offered.
 */
export function UpdateRoomDialog({
  room,
  currentTag,
  currentImage,
  tags,
  currentDeploymentTag,
  busy,
  versionRows = VERSION_ROWS,
  busyLabel,
  follows = false,
  inUse = false,
  getVersions,
  onUpgrade,
  onClose,
}: UpdateRoomDialogProps) {
  const [versions, setVersions] = useState<NdmspcRoomVersion[] | null>(null);
  /** Whether this room should follow the deployment from here on; the lock is what a room starts at. */
  const [follow, setFollow] = useState(follows);

  useEffect(() => {
    let live = true;
    void getVersions()
      .then((list) => {
        if (live) setVersions(list);
      })
      .catch(() => {
        // A history that cannot be read leaves the tags: the dialog still works.
        if (live) setVersions([]);
      });
    return () => {
      live = false;
    };
  }, [getVersions]);

  // The versions worth offering: ones the room actually ran, other than the one it is on now. The tag
  // the room already holds is likewise not a target (rolling onto it would change nothing).
  const history = (versions ?? []).filter(
    (version) =>
      version.image !== undefined && version.image !== "" && version.image !== currentImage,
  );

  /**
   * What the room can be rolled onto, as one list: every tag the deployment's skeleton lists
   * (`imageTags`, the configured version history) then the images this room has already run, other
   * than the one it holds.
   *
   * The deployment's tags come first because moving a room onto what the deployment runs now is the
   * common case, and rolling it back is the fallback. The tag the room is already on is not offered:
   * rolling onto it would change nothing.
   */
  const deploymentTag = currentDeploymentTag ?? "";
  const offered = tags.filter((tag) => tag !== currentTag);
  const tagTargets = (
    deploymentTag !== "" && !offered.includes(deploymentTag) ? [deploymentTag, ...offered] : offered
  ).map((tag) => ({ value: `tag:${tag}`, label: tag, current: tag === deploymentTag }));
  const targets: { value: string; label: string; current?: boolean }[] = [
    ...tagTargets,
    ...history.map((version) => ({
      value: `image:${version.image}`,
      label: version.imageTag ?? version.image ?? version.revision,
    })),
  ];
  /** With one target there is nothing to choose, so the dialog says it rather than asking. */
  const onlyTarget = targets.length === 1 ? targets[0] : undefined;

  const [chosen, setChosen] = useState(() => targets[0]?.value ?? "");
  const [outcome, setOutcome] = useState<{ ok: boolean; code: string; error: string } | null>(null);

  // What will be rolled onto: the choice, or the only thing on offer. The versions are read
  // asynchronously, so a list that arrives after the first render must not leave this pointing at
  // nothing.
  const target = chosen !== "" ? chosen : (targets[0]?.value ?? "");
  const canSubmit = target !== "" && !busy;
  const refusedInUse = outcome !== null && !outcome.ok && outcome.code === "in_use";
  const nothingToOffer = targets.length === 0;

  const submit = (force: boolean) => {
    const picked = target.startsWith("image:")
      ? { image: target.slice("image:".length) }
      : { tag: target.slice("tag:".length) };
    void onUpgrade(picked, force, follow).then((result) => {
      // An accepted roll is the dialog's job done: the room reads as preparing in the list, which is
      // where its progress belongs. A refusal stays here, where acting on it is.
      if (result.ok) onClose();
      else setOutcome(result);
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update room {room}</DialogTitle>
          <DialogDescription>
            Roll this room onto another image: a newer tag upgrades it, an older tag - or one of the
            versions it has already run - reverts it. Only this room moves; the others are left
            alone.
          </DialogDescription>
        </DialogHeader>

        {/* The room's own choice about its image: locked (the default) it stays on whatever it is rolled
            onto, and following means it is rolled onto the deployment again the next time it is entered
            from idle. The two are asked here because this is where a revision is chosen - and a room
            locked here is never rolled on entry, whichever way the deployment moves. */}
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            className="mt-0.5 h-3.5 w-3.5 accent-primary"
            checked={!follow}
            onChange={(event) => setFollow(!event.target.checked)}
            aria-label="Keep this room on this revision"
          />
          <span>
            Keep this room on this revision
            <span className="block text-[11px]">
              Unticked, entering the room from idle rolls it onto the deployment's image first.
            </span>
          </span>
        </label>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ndmspc-room-version">Image</Label>
          {nothingToOffer ? (
            <p className="text-xs text-muted-foreground">
              This room is already on the only version there is to roll it onto.
            </p>
          ) : onlyTarget !== undefined ? (
            // One target is not a choice, so it is said rather than asked: the button below is the
            // whole dialog.
            <p className="text-xs text-muted-foreground">
              Roll it onto <span className="font-mono text-foreground">{onlyTarget.label}</span>.
            </p>
          ) : (
            <Select
              value={target}
              onValueChange={(next) => {
                if (next === null) return;
                setChosen(next);
                setOutcome(null);
              }}
            >
              <SelectTrigger id="ndmspc-room-version" aria-label="Image">
                <SelectValue />
              </SelectTrigger>
              {/* The configured version history plus the room's own revisions can still outgrow the
                  menu, so it is sized in rows and scrolls for the rest: enough to see where the versions
                  run, without a menu taller than the dialog it belongs to. */}
              <SelectContent
                style={{ maxHeight: `${versionRows * VERSION_ROW_PX + MENU_PADDING_PX}px` }}
              >
                {targets.map((option) => (
                  <SelectItem key={option.value} value={option.value} label={option.label}>
                    <span className="font-mono">{option.label}</span>
                    {/* The only thing worth saying about one of these: it is what the deployment runs
                        now. The rest are earlier ones, and their place in the list says so already. */}
                    {option.current === true ? (
                      <span className="ml-2 text-muted-foreground">current</span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {versions === null && !nothingToOffer ? (
            <p className="text-[11px] text-muted-foreground">loading versions…</p>
          ) : null}
          <p className="text-[11px] text-muted-foreground">
            This room is on{" "}
            {currentTag !== undefined && currentTag !== "" ? currentTag : "an unknown image"}.
          </p>
        </div>

        {refusedInUse ? (
          <p className="rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-700">
            Somebody is in this room. Rolling it replaces its revision under them, so an open
            websocket is dropped. Replace its revision anyway?
          </p>
        ) : inUse ? (
          // Said before the roll rather than after a refusal (see `inUse`): the answer is the button
          // below, and asking it first is what keeps the prompt from appearing, vanishing and returning.
          <p className="rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-700">
            Somebody is in this room. Rolling it replaces its revision under them, so an open
            websocket is dropped — press Replace anyway to go ahead.
          </p>
        ) : outcome !== null && !outcome.ok ? (
          <p className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
            {outcome.error !== "" ? outcome.error : "The router refused the update."}
            {outcome.code !== "" ? ` (${outcome.code})` : ""}
          </p>
        ) : null}

        {busy ? (
          <p className="flex items-center gap-2 text-xs text-amber-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {busyLabel === "" ? "updating" : busyLabel}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {refusedInUse || inUse ? (
            <Button variant="destructive" disabled={!canSubmit} onClick={() => submit(true)}>
              Replace anyway
            </Button>
          ) : (
            <Button disabled={!canSubmit} onClick={() => submit(false)}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Update
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One room a bulk edit would change, and what it is on now. */
export interface EditRoomTarget {
  room: string;
  /** The size it runs at; absent when the router reports none. */
  profile?: string;
  /** The image tag it is on; absent when the router reports none. */
  imageTag?: string;
  /** Whether somebody is in it, which a roll would replace under them. */
  inUse: boolean;
}

export interface EditRoomsDialogProps {
  /** The ticked rooms, with what each is on now. */
  rooms: readonly EditRoomTarget[];
  /** The pod profiles the deployment offers, by name; empty (or absent) when it offers none. */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** The tags the deployment offers (see {@link NdmspcRoomList.imageTags}). */
  tags: string[];
  /** The deployment's current tag: the roll target preselected when there is one. */
  currentDeploymentTag?: string;
  busy: boolean;
  busyLabel: string;
  /** What the router answered, once it has; `null` while it runs. */
  result: NdmspcRoomApplyReport | null;
  /**
   * Applies the change to `included` (the rooms left after the choice about the ones in use); `force`
   * says the rooms somebody is in are to be rolled anyway.
   */
  onApply: (change: NdmspcRoomChange, included: readonly string[], force: boolean) => void;
  onClose: () => void;
}

/** What the rooms' own answer about their image is to become: each keeps what it has, is locked where it
 *  lands, or follows the deployment. */
type ImagePolicy = "none" | "keep" | "follow";

/**
 * Changes the size, the image, or both, of several rooms at once.
 *
 * Every field is opt-in - a checkbox says whether it is to be changed at all - so nothing is touched by
 * accident, the lists of real sizes and tags stay free of a "leave it" entry, and what will change is
 * readable before anything runs. Each change rolls the rooms onto a new revision, so a room somebody is
 * in is left alone unless that is asked for here.
 */
export function EditRoomsDialog({
  rooms,
  profiles,
  tags,
  currentDeploymentTag,
  busy,
  busyLabel,
  result,
  onApply,
  onClose,
}: EditRoomsDialogProps) {
  const one = rooms.length === 1;
  // Smallest first, as everywhere a size is chosen: the list reads as a ramp.
  const names = profilesBySize(profiles);
  const showProfiles = names.length > 0;
  const deploymentTag = currentDeploymentTag ?? "";
  const offered = tags.filter((tag) => tag !== "");
  // The deployment's current tag leads the list when the router does not already list it: moving the
  // rooms onto what the deployment runs now is what a bulk roll is usually for.
  const rollTargets = (
    deploymentTag !== "" && !offered.includes(deploymentTag) ? [deploymentTag, ...offered] : offered
  ).map((tag) => ({ value: tag, label: tag, current: tag === deploymentTag }));

  const [resize, setResize] = useState(false);
  const [size, setSize] = useState(() => names[0] ?? "");
  const [roll, setRoll] = useState(false);
  const [tag, setTag] = useState(() => rollTargets[0]?.value ?? "");
  const [policy, setPolicy] = useState<ImagePolicy>("none");
  const [includeInUse, setIncludeInUse] = useState(false);

  const inUse = rooms.filter((room) => room.inUse);
  // The rooms the change is actually applied to: one somebody is in is left alone unless asked for.
  const included = includeInUse ? rooms : rooms.filter((room) => !room.inUse);
  const resizeTo = resize && showProfiles ? size : "";
  const rollTo = roll ? tag : "";
  const finished = result !== null;
  const canApply = !busy && included.length > 0 && (resizeTo !== "" || rollTo !== "");

  // What became of each room, by id: `changed`, `left alone` (somebody was in it), or `failed` with the
  // router's own reason - said where the room is, rather than counted in the footer alone.
  const outcomes = new Map<string, "changed" | "skipped" | "failed">();
  for (const room of result?.applied ?? []) outcomes.set(room, "changed");
  for (const room of result?.skipped ?? []) outcomes.set(room, "skipped");
  const reasons = new Map<string, { error: string; code: string }>();
  for (const failure of result?.failed ?? []) {
    outcomes.set(failure.room, "failed");
    reasons.set(failure.room, failure);
  }

  const policyHint =
    policy === "keep"
      ? "Locked where they land: entering one does not roll it again."
      : policy === "follow"
        ? "Entering one from idle rolls it onto the deployment's image first."
        : "Each room keeps the answer it already had.";

  const submit = () => {
    if (!canApply) return;
    const change: NdmspcRoomChange = {};
    if (resizeTo !== "") change.profile = resizeTo;
    if (rollTo !== "") {
      change.tag = rollTo;
      // Asked for only when the image moves: it is an answer about the roll, and a room that is not
      // rolled keeps the one it has.
      if (policy !== "none") change.autoUpdate = policy === "follow";
    }
    onApply(
      change,
      included.map((room) => room.room),
      includeInUse && inUse.length > 0,
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{one ? "Edit the room" : `Edit ${rooms.length} rooms`}</DialogTitle>
          <DialogDescription>
            Change the size, the image, or both, of every room below. Each change is applied to the
            room itself, so it rolls onto a new revision and comes back with its session.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-40 flex-col gap-1 overflow-auto rounded border border-border/40 bg-muted/20 p-2">
          {rooms.map((room) => {
            const outcome = outcomes.get(room.room) ?? null;
            const reason = reasons.get(room.room) ?? null;
            return (
              <div
                key={room.room}
                className="flex items-start justify-between gap-3 rounded bg-muted/30 px-2 py-1 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{room.room}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {room.profile !== undefined && room.profile !== "" ? room.profile : "no size"}
                    {" · "}
                    {room.imageTag !== undefined && room.imageTag !== ""
                      ? room.imageTag
                      : "an unknown image"}
                  </p>
                  {/* Why it failed, where the room is: it is the only thing here worth acting on. */}
                  {reason !== null ? (
                    <p className="truncate text-[11px] text-destructive" title={reason.error}>
                      {reason.error}
                      {reason.code !== "" ? ` (${reason.code})` : ""}
                    </p>
                  ) : null}
                </div>
                {outcome === "changed" ? (
                  <span className="shrink-0 text-[11px] font-medium text-emerald-600">changed</span>
                ) : outcome === "skipped" ? (
                  <span className="shrink-0 text-[11px] text-amber-600">left alone (in use)</span>
                ) : outcome === "failed" ? (
                  <span className="shrink-0 text-[11px] font-medium text-destructive">failed</span>
                ) : room.inUse ? (
                  <span className="shrink-0 text-[11px] text-amber-600">in use</span>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Each field is a choice to change it or not: ticking the box is what makes the value below
            count, so opening the dialog and pressing Apply cannot change anything by surprise. */}
        {showProfiles ? (
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={resize}
                disabled={busy || finished}
                onChange={(event) => setResize(event.target.checked)}
              />
              Change the size of these rooms
            </label>
            <Select
              value={size}
              onValueChange={(next) => {
                if (next !== null) setSize(next);
              }}
            >
              <SelectTrigger
                id="ndmspc-rooms-size"
                aria-label="Room size"
                disabled={!resize || busy || finished}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {names.map((name) => (
                  <SelectItem key={name} value={name} label={name}>
                    {name}
                    {profileResources(profiles, name) !== "" ? (
                      <span className="ml-2 text-muted-foreground">
                        {profileResources(profiles, name)}
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {resize && profileResources(profiles, size) !== "" ? (
              <p className="text-[11px] text-muted-foreground">
                {size}: {profileResources(profiles, size)}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-primary"
              checked={roll}
              disabled={busy || finished || rollTargets.length === 0}
              onChange={(event) => setRoll(event.target.checked)}
            />
            Roll these rooms onto another image
          </label>
          {rollTargets.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              This deployment offers no image to roll a room onto.
            </p>
          ) : (
            <Select
              value={tag}
              onValueChange={(next) => {
                if (next !== null) setTag(next);
              }}
            >
              <SelectTrigger
                id="ndmspc-rooms-image"
                aria-label="Image"
                disabled={!roll || busy || finished}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rollTargets.map((option) => (
                  <SelectItem key={option.value} value={option.value} label={option.label}>
                    <span className="font-mono">{option.label}</span>
                    {/* The only thing worth saying about one of these: it is what the deployment runs
                        now. The rest are earlier ones, and their place in the list says so already. */}
                    {option.current ? (
                      <span className="ml-2 text-muted-foreground">current</span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {/* Asked only when the image moves: it is an answer about the roll that follows it. */}
          {roll && rollTargets.length > 0 ? (
            <div className="flex flex-col gap-1.5 pt-1">
              <Label htmlFor="ndmspc-rooms-policy">After the roll</Label>
              <Select
                value={policy}
                onValueChange={(next) => {
                  if (next !== null) setPolicy(next as ImagePolicy);
                }}
              >
                <SelectTrigger
                  id="ndmspc-rooms-policy"
                  aria-label="After the roll"
                  disabled={busy || finished}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" label="leave as is">
                    leave as is
                  </SelectItem>
                  <SelectItem value="keep" label="keep on this revision">
                    keep on this revision
                  </SelectItem>
                  <SelectItem value="follow" label="follow the deployment">
                    follow the deployment
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{policyHint}</p>
            </div>
          ) : null}
        </div>

        {/* A room somebody is in: what a roll does to them is the one consequence worth stating, and the
            choice about it belongs before anything runs rather than in a refusal afterwards. */}
        {inUse.length > 0 && !finished ? (
          <div className="flex flex-col gap-1.5">
            <p className="rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-700">
              {one ? "Somebody is in this room." : `Somebody is in ${inUse.length} of these rooms.`}{" "}
              Rolling or resizing one replaces its revision under them, so an open websocket is
              dropped.
            </p>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={includeInUse}
                disabled={busy}
                onChange={(event) => setIncludeInUse(event.target.checked)}
              />
              Change {inUse.length === 1 ? "it" : `them (${inUse.length})`} anyway — left alone
              otherwise
            </label>
          </div>
        ) : null}

        {!canApply && !busy && !finished ? (
          <p className="text-[11px] text-muted-foreground">
            {included.length === 0
              ? "Every room here is in use: include them to change them."
              : "Choose a size, an image, or both."}
          </p>
        ) : null}

        {busy ? (
          <p className="flex items-center gap-2 text-xs text-amber-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {busyLabel === "" ? "updating" : busyLabel} — each room is rolled and waits for its
            revision, so this takes a while.
          </p>
        ) : null}

        {finished && result !== null ? (
          <p className="text-xs text-muted-foreground">
            Changed {result.applied.length} room(s)
            {result.skipped.length > 0 ? `, ${result.skipped.length} in use and left alone` : ""}
            {result.failed.length > 0 ? `, ${result.failed.length} could not be changed` : ""}.
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {finished ? "Close" : "Cancel"}
          </Button>
          {/* The action goes away once it has run: what is left to do is read the outcome. */}
          {finished ? null : (
            <Button onClick={submit} disabled={!canApply}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {included.length === 1 ? "Apply to 1 room" : `Apply to ${included.length} rooms`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
