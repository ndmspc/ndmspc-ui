/**
 * NDMSPC UI — `NdmspcSettingsDialog`.
 *
 * The app's settings, in one place, grouped the way they are thought about:
 *
 * - **General** — how the app behaves as you work (auto-save of a room's state);
 * - **Sign-in** — whether your sign-in is repeated on the next visit;
 * - **Data** — what this app remembers in this browser, and the two ways to undo it (forget the tour,
 *   clear everything).
 *
 * The theme and the analytics answer are chosen where they are used (the account menu's Theme
 * submenu, the bar's pulse), so they are not repeated here; this dialog holds what has no other home.
 */
import { RotateCcw, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { getAutoSave, setAutoSave, subscribeAutoSave } from "../../explorer/autosave";
import { clearAppStorage, listAppStorageKeys } from "../../settings/local";
import { forgetTour } from "../../tour";
import { cn } from "../../utils";
import { rememberedSignIn, rememberEnabled, setRememberEnabled } from "../NdmspcLogin/remember";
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

/** The sections the dialog offers, in order. */
const TABS = [
  { id: "general", label: "General" },
  { id: "signin", label: "Sign-in" },
  { id: "data", label: "Data" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function NdmspcSettingsDialog({ open, onOpenChange }: NdmspcSettingsDialogProps) {
  /** What the last action came to: an action that says nothing reads as one that did nothing. */
  const [done, setDone] = useState("");
  /** Whether the destructive confirmation is showing. */
  const [confirming, setConfirming] = useState(false);
  /** The section showing. */
  const [tab, setTab] = useState<TabId>("general");

  // Read while the dialog is open, so the count is what is really there; closed, there is nothing to
  // report and no reason to look at storage.
  const stored = open ? listAppStorageKeys().length : 0;

  // Both settings live in their own module stores (the room's auto-save, the sign-in to repeat), so
  // the dialog reads and writes the same values the room and the login card do.
  const autoSave = useSyncExternalStore(subscribeAutoSave, getAutoSave, getAutoSave);
  const [remember, setRemember] = useState(() => rememberEnabled());
  const [rememberedId, setRememberedId] = useState(() => rememberedSignIn());

  const resetTour = () => {
    forgetTour();
    setDone(
      "All tours are forgotten: the workflow tour starts on its own again the next time this app is opened, and no tour is ticked as finished.",
    );
  };

  const clearAll = () => {
    const removed = clearAppStorage();
    setConfirming(false);
    // Clearing wipes the settings this dialog shows too, so what it shows is read again.
    setRemember(rememberEnabled());
    setRememberedId(rememberedSignIn());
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
              How this app behaves, and what it remembers in this browser. Nothing here changes the
              room you are in, unless the setting says so.
            </DialogDescription>
          </DialogHeader>

          {/* One strip of sections, the same shape as the app's own view switcher, so what a setting
              belongs to is said before it is read. */}
          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex items-center gap-0.5 self-start rounded-full border border-border/60 bg-muted/30 p-0.5"
          >
            {TABS.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex min-h-40 flex-col gap-3">
            {tab === "general" ? (
              <Setting
                title="Auto-save a room's state"
                note="Keep the branch picked, the steps saved forward, the shown view and the pad arrangements of each room in this browser as you work, so a reload does not lose them. Off, the room's Save button is how they are written and leaving asks before dropping them."
              >
                <Toggle
                  label="Auto-save a room's state"
                  checked={autoSave}
                  onChange={(next) => setAutoSave(next)}
                />
              </Setting>
            ) : null}

            {tab === "signin" ? (
              <Setting
                title="Sign in automatically"
                note={
                  rememberedId === "" || !remember
                    ? "Keep the sign-in method you use, and this app signs in with it as it loads — so a reload, or arriving through a link, costs no click."
                    : `This app signs in with “${rememberedId}” as it loads. Signing out forgets the choice.`
                }
              >
                <Toggle
                  label="Sign in automatically"
                  checked={remember}
                  onChange={(next) => {
                    setRemember(next);
                    setRememberEnabled(next);
                    setRememberedId(rememberedSignIn());
                  }}
                />
              </Setting>
            ) : null}

            {tab === "data" ? (
              <>
                <section className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">Guided tours</span>
                    <span className="text-[11px] text-muted-foreground">
                      Forget that the tours have been shown, and which ones you have finished: the
                      workflow tour starts on its own again, and the tick beside every tour you have
                      walked goes.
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
                    Forget tours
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
              </>
            ) : null}
          </div>

          {done === "" ? null : <p className="text-[11px] text-primary">{done}</p>}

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

/** One setting: what it is, why it is there, and the control that changes it. */
function Setting({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-foreground">{title}</span>
        <span className="text-[11px] leading-5 text-muted-foreground">{note}</span>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </section>
  );
}

/** A labelled checkbox, the shape the rest of the app uses for one. */
function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
      <input
        type="checkbox"
        className="h-3.5 w-3.5 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={label}
      />
      {checked ? "On" : "Off"}
    </label>
  );
}
