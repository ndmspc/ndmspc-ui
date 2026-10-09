/**
 * NDMSPC UI — `NdmspcSettingsDialog`.
 *
 * The app's settings, in one place: what it remembers in this browser, and the two things worth being
 * able to undo — the tour it has already shown, and everything else it has stored.
 *
 * It holds what has no other home. The theme and the analytics answer are chosen where they are used
 * (the account menu's Theme submenu, the bar's pulse), so they are not repeated here; what this dialog
 * adds is the way back: a first visit again, or a browser with nothing remembered.
 */
import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";

import { clearAppStorage, listAppStorageKeys } from "../../settings/local";
import { forgetTour } from "../../tour";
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

export interface NdmspcSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function NdmspcSettingsDialog({ open, onOpenChange }: NdmspcSettingsDialogProps) {
  /** What the last action came to: an action that says nothing reads as one that did nothing. */
  const [done, setDone] = useState("");
  /** Whether the destructive confirmation is showing. */
  const [confirming, setConfirming] = useState(false);

  // Read while the dialog is open, so the count is what is really there; closed, there is nothing to
  // report and no reason to look at storage.
  const stored = open ? listAppStorageKeys().length : 0;

  const resetTour = () => {
    forgetTour();
    setDone("The tour will start again on its own the next time this app is opened.");
  };

  const clearAll = () => {
    const removed = clearAppStorage();
    setConfirming(false);
    setDone(
      removed === 0
        ? "Nothing was stored in this browser."
        : `Forgot ${removed} stored item(s). Reload to see the defaults.`,
    );
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setDone("");
            setConfirming(false);
          }
          onOpenChange(next);
        }}
      >
        <DialogContent data-tour="settings">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>
              What this app remembers in this browser. Nothing here changes the room you are in.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            <section className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">Guided tour</span>
                <span className="text-[11px] text-muted-foreground">
                  Forget that the tour has been shown, so it starts on its own again.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={resetTour}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset tour
              </Button>
            </section>

            <section className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">Stored settings</span>
                <span className="text-[11px] text-muted-foreground">
                  {stored === 0
                    ? "Nothing is stored in this browser."
                    : `${stored} item(s) here: the theme, the tour, the analytics answer, room pads. Signing in is not one of them.`}
                </span>
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="shrink-0"
                disabled={stored === 0}
                onClick={() => setConfirming(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </Button>
            </section>

            {done === "" ? null : <p className="text-[11px] text-primary">{done}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clearing is not undoable and takes the theme with it, so it asks once, in the app's own
          destructive shape (the same one deleting a room uses). */}
      {confirming ? (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next) setConfirming(false);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear stored settings?</AlertDialogTitle>
              <AlertDialogDescription>
                This forgets the theme, the tour and the analytics answer in this browser. Rooms and
                their sessions live on the server and are not touched.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={clearAll}>
                Clear all
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  );
}
