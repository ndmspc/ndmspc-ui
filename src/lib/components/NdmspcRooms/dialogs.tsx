/**
 * NDMSPC UI — room dialogs.
 *
 * The create-room prompt, the delete confirmation and the restore review, built on the library's
 * shadcn (Base UI) primitives. Focus trap, ESC handling, focus restore, scroll lock and the ARIA
 * wiring come from the primitive rather than being hand-rolled, and the delete confirmation is an
 * `AlertDialog` so an outside press does not dismiss it.
 */
import { Loader2 } from "lucide-react";
import { useState } from "react";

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
import type {
  NdmspcRoomBackup,
  NdmspcRoomProfile,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
} from "../../rooms/types";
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
  /** Called with the room id and the profile it should be created at ("" when none was chosen). */
  onCreate: (room: string, profile: string) => void;
  onClose: () => void;
}

/** Prompts for a room id and a size, and creates it. */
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
  const room = value.trim();
  const canSubmit = room !== "" && !busy;

  // Smallest first: a size list reads as a ramp, not alphabetically.
  const names = profilesBySize(profiles);
  // The choice is shown only when there is one to make: a deployment that defines no profiles gets
  // rooms whatever their own spec declares, and the dialog says nothing about size.
  const showProfiles = names.length > 0;
  const profile = showProfiles ? (chosen !== "" ? chosen : (defaultProfile ?? names[0])) : "";

  const submit = () => {
    if (canSubmit) onCreate(room, profile);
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

        {busy ? (
          <p className="text-xs text-amber-600">
            Still running: {busyLabel}. Wait until it finishes.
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
        {busy ? <p className="text-xs text-amber-600">Still running: {busyLabel}.</p> : null}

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
