/**
 * NDMSPC UI — `NdmspcSessionDialog`.
 *
 * The one place a room's session is named: starting one, or editing the name of the one it is on. Both
 * are the same gesture — give it a name the room keeps — so both are this dialog, opened in one of two
 * modes. It only ever sets the name; nothing about the session itself changes.
 */
import { useState } from "react";

import { Trash2 } from "lucide-react";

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

export interface NdmspcSessionDialogProps {
  /** Whether this names a session the room should start, or renames the one it is on. */
  mode: "new" | "rename";
  /** The tool group a new session belongs to, for the wording. */
  group: string;
  /** What the field starts with; the room's own name for a rename. */
  name: string;
  /** The id the session is identified by, shown so it is clear which one is being named. */
  hash?: string;
  /** Called to put the dialog away, and once a name has been confirmed. */
  onClose: () => void;
  /** Called with the name the user confirmed. */
  onSubmit: (name: string) => void;
  /** Called to delete the session; left out when there is nothing to delete (a new one). */
  onDelete?: () => void;
}

export default function NdmspcSessionDialog({
  mode,
  group,
  name,
  hash = "",
  onClose,
  onSubmit,
  onDelete,
}: NdmspcSessionDialogProps) {
  const [value, setValue] = useState(name);
  /** Deleting asks twice: it takes the session and everything done in it. */
  const [confirming, setConfirming] = useState(false);
  const confirm = value.trim();
  const submit = () => {
    if (confirm === "") return;
    onSubmit(confirm);
    onClose();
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
          <DialogTitle>{mode === "new" ? `New ${group} session` : "Edit session"}</DialogTitle>
          <DialogDescription>
            {mode === "new"
              ? "Start a session for this group. Everyone follows it."
              : "What the room calls this session. Everyone sees the same name."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ndmspc-session-name">Name</Label>
          <Input
            id="ndmspc-session-name"
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
            }}
            placeholder={mode === "new" ? `${group} 2` : "Session name"}
          />
          {/* The id it is identified by, next to the name people use: which session this is, said in a
              way that does not depend on what it happens to be called. */}
          {hash === "" ? null : (
            <p className="text-[10px] text-muted-foreground">
              Session id <span className="font-mono">{hash}</span>
            </p>
          )}
        </div>

        {/* Only a session that exists can go away, and only after it is clear what goes with it. */}
        {mode === "rename" && onDelete !== undefined ? (
          <div className="border-t border-border pt-3">
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] text-muted-foreground">
                  Delete this session and everything done in it?
                </p>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    onDelete();
                    onClose();
                  }}
                >
                  Delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                  Keep it
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirming(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete session
              </Button>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={confirm === ""}>
            {mode === "new" ? "Start session" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
