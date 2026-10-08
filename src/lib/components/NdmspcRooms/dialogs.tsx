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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import type {
  NdmspcRoomBackup,
  NdmspcRoomConfig,
  NdmspcRoomImportResult,
  NdmspcRoomProfile,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomVersion,
} from "../../rooms/types";
import { asConfig, parseConfig } from "./config";
import { formatAge, formatClock, profileResources, profilesBySize } from "./format";

export interface CreateRoomDialogProps {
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
   * Called with the room id, the profile it should be created at ("" when none was chosen) and the
   * config to create it from - a document a room's Export wrote, or `null` for an empty room. A room
   * created from a config is the same operation as importing into one: it is created carrying the
   * config's session, so naming a room that already exists replaces it.
   */
  onCreate: (room: string, profile: string, config: NdmspcRoomConfig | null) => void;
  onClose: () => void;
}

/** Prompts for a room id and a size - and, optionally, a config to start it from - and creates it. */
export function CreateRoomDialog({
  busy,
  busyLabel,
  profiles,
  defaultProfile,
  onCreate,
  onClose,
}: CreateRoomDialogProps) {
  const [value, setValue] = useState("");
  const [chosen, setChosen] = useState(defaultProfile ?? "");
  const [config, setConfig] = useState<NdmspcRoomConfig | null>(null);
  const [configName, setConfigName] = useState("");
  const [configFailure, setConfigFailure] = useState("");
  const configInput = useRef<HTMLInputElement>(null);
  const room = value.trim();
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
    if (canSubmit) onCreate(room, profile, config);
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent data-tour="create-room">
        <DialogHeader>
          <DialogTitle>Create a room</DialogTitle>
          <DialogDescription>
            Give the room an id. It is created in the background and named after you, so the same id
            can be somebody else&apos;s room too; an id that already exists opens that room.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ndmspc-room-id">Room id</Label>
          <Input
            id="ndmspc-room-id"
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
            }}
            placeholder="my-room"
            disabled={busy}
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
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!canSubmit}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ConfirmCloseDialogProps {
  room: string;
  preparing: boolean;
  busy: boolean;
  busyLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirms deleting a room. */
export function ConfirmCloseDialog({
  room,
  preparing,
  busy,
  busyLabel,
  onConfirm,
  onClose,
}: ConfirmCloseDialogProps) {
  const canConfirm = !busy;

  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete a room</AlertDialogTitle>
          <AlertDialogDescription>
            Delete the room <span className="font-medium text-foreground">{room}</span>?
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* A room can be deleted while it is still being created - the router
            cancels that creation, so say it rather than let it look ordinary. */}
        {preparing ? (
          <p className="text-xs text-amber-600">
            Its creation is still running and will be cancelled.
          </p>
        ) : null}
        {busy ? (
          <p className="text-xs text-amber-600">{busyLabel} — wait for it to finish.</p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={!canConfirm} onClick={onConfirm}>
            Delete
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

export interface ImportRoomDialogProps {
  /** The room being imported into, by id. */
  room: string;
  /** The sizes the deployment offers; empty when it offers none. */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** Whether an action is in flight in the view - the same flag the toolbar is disabled by. */
  busy: boolean;
  /** What the in-flight action is doing, for the wait to say. */
  busyLabel: string;
  /** The router's answer, once the import has run; `null` until then. */
  result: NdmspcRoomImportResult | null;
  /** Why it was refused, when it was - the router's own message. */
  error: string;
  /** Runs the import: the configuration as it was read, and the size to create the room at. */
  onImport: (config: NdmspcRoomConfig, profile: string) => void;
  onClose: () => void;
}

/**
 * Reviews a config before it replaces a room.
 *
 * The room is deleted and created again from the config, so what is about to happen is shown before
 * it does: which room the file was exported from, whether a session comes back, and at what size. The
 * file is uploaded and nothing else - nothing here fetches a document over the network, so an import
 * adds no request surface a file picker does not.
 */
export function ImportRoomDialog({
  room,
  profiles,
  busy,
  busyLabel,
  result,
  error,
  onImport,
  onClose,
}: ImportRoomDialogProps) {
  const [config, setConfig] = useState<NdmspcRoomConfig | null>(null);
  const [source, setSource] = useState("");
  const [failure, setFailure] = useState("");
  const [profile, setProfile] = useState("");
  const configInput = useRef<HTMLInputElement>(null);

  const names = profilesBySize(profiles);
  const configProfile = config?.profile ?? "";
  // An explicit choice wins; without one the configuration's own size is taken, which is what the
  // router would take - then the deployment's smallest, as a create would.
  const effective =
    profile !== "" ? profile : configProfile !== "" ? configProfile : (names[0] ?? "");
  const finished = result !== null || error !== "";
  const steps = config?.steps ?? [];

  const read = (file: File) => {
    setFailure("");
    void file
      .text()
      .then((text) => {
        const loaded = asConfig(parseConfig(text));
        if (loaded === null) {
          setFailure("That file is not a room configuration.");
          return;
        }
        setConfig(loaded);
        setSource(file.name);
        setProfile("");
      })
      .catch(() => {
        setFailure("Could not read that file.");
      });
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
          <DialogTitle>Import into {room}</DialogTitle>
          <DialogDescription>
            {room} is deleted and created again from the config, so its current work is lost. A room
            that is not there yet is simply created at the config&apos;s own size.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-8 shrink-0 rounded-lg text-xs"
            disabled={busy}
            onClick={() => configInput.current?.click()}
          >
            {config === null ? "Load config…" : "Change…"}
          </Button>
          {config !== null ? (
            <span className="truncate text-[11px] text-muted-foreground" title={source}>
              {source}
            </span>
          ) : null}
          <input
            ref={configInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) read(file);
            }}
          />
        </div>

        {failure !== "" ? <p className="text-[11px] text-destructive">{failure}</p> : null}

        {config !== null ? (
          <div className="flex flex-col gap-0.5">
            <p className="text-[11px] text-muted-foreground">
              {config.file === undefined ? "no file" : `file ${config.file}`}
              {steps.length === 0
                ? " · no steps"
                : ` · ${steps.length} step(s): ${steps.map((step) => step.action).join(", ")}`}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {config.view === undefined
                ? "nothing was on screen, so the room comes back with those steps alone"
                : "what was on screen comes back too: the sessions and the pads"}
            </p>
          </div>
        ) : null}

        {config !== null && names.length > 0 ? (
          <div className="flex flex-col gap-1">
            <Label
              htmlFor="ndmspc-import-profile"
              className="text-[11px] uppercase tracking-wide text-muted-foreground"
            >
              size
            </Label>
            <Select
              value={effective}
              onValueChange={(next) => {
                if (next !== null) setProfile(next);
              }}
            >
              <SelectTrigger id="ndmspc-import-profile" aria-label="Room size">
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
          </div>
        ) : null}

        {finished ? (
          <div className="flex flex-col gap-1 rounded border border-border/40 bg-muted/20 p-2">
            {result !== null ? (
              <>
                <p className="text-[11px]">
                  {result.room}{" "}
                  {result.revision === "" ? "was created" : `is on ${result.revision}`}
                  {result.profile !== undefined && result.profile !== ""
                    ? ` at ${result.profile}`
                    : ""}
                  {result.session === "restored" ? " · its session came back" : ""}
                </p>
                {(result.skipped ?? []).map((skip) => (
                  <p key={skip.setting} className="text-[11px] text-muted-foreground">
                    {skip.setting} not applied: {skip.reason}
                  </p>
                ))}
              </>
            ) : (
              <p className="text-[11px] text-destructive">{error}</p>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {finished ? "Close" : "Cancel"}
          </Button>
          {/* The action goes away once it has run: what is left to do is read the outcome. */}
          {finished ? null : (
            <Button
              disabled={busy || config === null}
              onClick={() => {
                if (config === null) return;
                onImport(config, effective);
              }}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {busy ? busyLabel : `Replace ${room}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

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
  /** What the in-flight action is doing, for the wait to say. */
  busyLabel: string;
  /**
   * The images this room has actually run (its Knative revisions), newest first - the rollback list.
   * Read when the dialog opens; a failure leaves it empty and the tags are still offered.
   */
  getVersions: () => Promise<NdmspcRoomVersion[]>;
  /**
   * Rolls the room onto the chosen target (`tag` or `image`); `force` overrides the router's in-use
   * refusal. The result's `code` is how the dialog knows a refusal it may override (`in_use`) from a
   * failure it cannot.
   */
  onUpgrade: (
    target: { tag?: string; image?: string },
    force: boolean,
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
  busyLabel,
  getVersions,
  onUpgrade,
  onClose,
}: UpdateRoomDialogProps) {
  const [versions, setVersions] = useState<NdmspcRoomVersion[] | null>(null);
  // One reading of the clock for the whole dialog: the ages are relative to when it opened, and would
  // otherwise change under the user as the component re-rendered.
  const [now] = useState(() => Date.now());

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
  const tagTargets = tags.filter((tag) => tag !== currentTag);
  // The tag the deployment wants a room on is the natural default; the first tag otherwise.
  const defaultTag =
    currentDeploymentTag !== undefined && currentDeploymentTag !== ""
      ? currentDeploymentTag
      : (tags[0] ?? "");

  const [chosen, setChosen] = useState(() =>
    defaultTag !== "" ? `tag:${defaultTag}` : history.length > 0 ? `image:${history[0].image}` : "",
  );
  const [outcome, setOutcome] = useState<{ ok: boolean; code: string; error: string } | null>(null);

  const canSubmit = chosen !== "" && !busy;
  const refusedInUse = outcome !== null && !outcome.ok && outcome.code === "in_use";
  const nothingToOffer = tagTargets.length === 0 && history.length === 0;

  const submit = (force: boolean) => {
    const target = chosen.startsWith("image:")
      ? { image: chosen.slice("image:".length) }
      : { tag: chosen.slice("tag:".length) };
    void onUpgrade(target, force).then((result) => {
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

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ndmspc-room-version">Image</Label>
          {nothingToOffer ? (
            <p className="text-xs text-muted-foreground">
              This deployment offers no other tag, and the room has no earlier version to roll back
              to.
            </p>
          ) : (
            <Select
              value={chosen}
              onValueChange={(next) => {
                if (next === null) return;
                setChosen(next);
                setOutcome(null);
              }}
            >
              <SelectTrigger id="ndmspc-room-version" aria-label="Image">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tagTargets.length > 0 ? (
                  <SelectGroup>
                    <SelectGroupLabel>deployment tags</SelectGroupLabel>
                    {tagTargets.map((tag) => (
                      <SelectItem key={tag} value={`tag:${tag}`} label={tag}>
                        {tag}
                        {tag === currentDeploymentTag ? (
                          <span className="ml-2 text-muted-foreground">current</span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
                {tagTargets.length > 0 && history.length > 0 ? <SelectSeparator /> : null}
                {history.length > 0 ? (
                  <SelectGroup>
                    <SelectGroupLabel>roll back to a version this room ran</SelectGroupLabel>
                    {history.map((version) => (
                      <SelectItem
                        key={version.revision}
                        value={`image:${version.image}`}
                        label={version.imageTag ?? version.image ?? version.revision}
                      >
                        {version.imageTag ?? version.image ?? version.revision}
                        {version.created !== undefined && version.created > 0 ? (
                          <span className="ml-2 text-muted-foreground">
                            {formatAge(version.created, now)}
                          </span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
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
          {refusedInUse ? (
            <Button variant="destructive" disabled={busy} onClick={() => submit(true)}>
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
