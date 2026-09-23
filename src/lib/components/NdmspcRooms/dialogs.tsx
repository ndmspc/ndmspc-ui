/**
 * NDMSPC UI — room dialogs.
 *
 * The create-room prompt and the delete confirmation, built on the library's
 * shadcn (Base UI) primitives. Focus trap, ESC handling, focus restore, scroll
 * lock and the ARIA wiring come from the primitive rather than being hand-rolled,
 * and the delete confirmation is an `AlertDialog` so an outside press does not
 * dismiss it.
 */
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

export interface CreateRoomDialogProps {
  busy: boolean;
  busyLabel: string;
  onCreate: (room: string) => void;
  onClose: () => void;
}

/** Prompts for a room id and creates it. */
export function CreateRoomDialog({ busy, busyLabel, onCreate, onClose }: CreateRoomDialogProps) {
  const [value, setValue] = useState("");
  const room = value.trim();
  const canSubmit = room !== "" && !busy;

  const submit = () => {
    if (canSubmit) onCreate(room);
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
