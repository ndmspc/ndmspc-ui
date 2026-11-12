/**
 * NDMSPC UI — `NdmspcSettingsDialog`.
 *
 * The app's settings, in one place, grouped the way they are thought about:
 *
 * - **General** — how the app behaves as you work (auto-save of a room's state, review before running);
 * - **Sign-in** — whether your sign-in is repeated on the next visit;
 * - **Data** — what this app remembers in this browser, and the two ways to undo it (forget the tour,
 *   clear everything).
 *
 * The theme and the analytics answer are chosen where they are used (the account menu's Theme
 * submenu, the bar's pulse), so they are not repeated here; this dialog holds what has no other home.
 *
 * The pane is a fixed size on purpose: the sections differ in length, and a dialog that grew and shrank
 * as one was picked moved its own controls under the pointer. The rail stays put, the content scrolls.
 */
import { Database, LogIn, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { getAutoSave, setAutoSave, subscribeAutoSave } from "../../explorer/autosave";
import { getReviewRun, setReviewRun, subscribeReviewRun } from "../../explorer/review";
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
import { Switch } from "../ui/switch";

export interface NdmspcSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The sections the dialog offers, in order. */
const TABS = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "signin", label: "Sign-in", icon: LogIn },
  { id: "data", label: "Data", icon: Database },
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
  const reviewRun = useSyncExternalStore(subscribeReviewRun, getReviewRun, getReviewRun);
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
        <DialogContent
          data-tour="settings"
          // Fixed footprint: the rail and the rows below never resize the dialog when a section changes.
          className="flex h-[min(34rem,calc(100dvh-2rem))] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        >
          <DialogHeader className="shrink-0 border-b px-5 py-4">
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>
              How this app behaves, and what it remembers in this browser. Nothing here changes the
              room you are in, unless the setting says so.
            </DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-1">
            {/* One rail of sections: settings are read down the side, the way a settings window is,
                rather than across a strip that moves when a section is picked. */}
            <div
              role="tablist"
              aria-label="Settings sections"
              aria-orientation="vertical"
              className="flex w-36 shrink-0 flex-col gap-0.5 border-r bg-muted/20 p-2"
            >
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(id)}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                      active
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {label}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              className="min-h-0 flex-1 overflow-y-auto px-5 py-3"
              aria-label={TABS.find((one) => one.id === tab)?.label}
            >
              {tab === "general" ? (
                <div className="divide-y">
                  <SettingRow
                    title="Auto-save a room's state"
                    note="Keep the branch picked, the steps saved forward, the shown view and the pad arrangements of each room in this browser as you work, so a reload does not lose them. Off, the room's Save button is how they are written and leaving asks before dropping them."
                  >
                    <Switch
                      aria-label="Auto-save a room's state"
                      checked={autoSave}
                      onCheckedChange={(next) => setAutoSave(next)}
                    />
                  </SettingRow>

                  <SettingRow
                    title="Review before running"
                    note="A step's Save & Run holds its configuration and opens the combinations dialog first, where the steps to (re)run are picked — which is also where what the room already holds is read. Off, the step runs at once. The step that starts a combination always runs at once: there is nothing to review until it has. The Explorer's own Review box is the same setting."
                  >
                    <Switch
                      aria-label="Review before running"
                      checked={reviewRun}
                      onCheckedChange={(next) => setReviewRun(next)}
                    />
                  </SettingRow>
                </div>
              ) : null}

              {tab === "signin" ? (
                <div className="divide-y">
                  <SettingRow
                    title="Sign in automatically"
                    note={
                      rememberedId === "" || !remember
                        ? "Keep the sign-in method you use, and this app signs in with it as it loads — so a reload, or arriving through a link, costs no click."
                        : `This app signs in with “${rememberedId}” as it loads. Signing out forgets the choice.`
                    }
                  >
                    <Switch
                      aria-label="Sign in automatically"
                      checked={remember}
                      onCheckedChange={(next) => {
                        setRemember(next);
                        setRememberEnabled(next);
                        setRememberedId(rememberedSignIn());
                      }}
                    />
                  </SettingRow>
                </div>
              ) : null}

              {tab === "data" ? (
                <div className="divide-y">
                  <ActionRow
                    title="Guided tours"
                    note="Forget that the tours have been shown, and which ones you have finished: the workflow tour starts on its own again, and the tick beside every tour you have walked goes."
                  >
                    <Button type="button" variant="outline" size="sm" onClick={resetTour}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Forget tours
                    </Button>
                  </ActionRow>

                  <ActionRow
                    title="Stored settings"
                    note={
                      stored === 0
                        ? "Nothing is stored in this browser."
                        : `${stored} item(s) here: the theme, the tour, the analytics answer, room pads. Signing in is not one of them.`
                    }
                  >
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={stored === 0}
                      onClick={() => setConfirming(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all
                    </Button>
                  </ActionRow>
                </div>
              ) : null}

              {done === "" ? null : (
                <p role="status" className="mt-3 text-xs text-primary">
                  {done}
                </p>
              )}
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 shrink-0 rounded-b-none bg-muted/30 px-5 py-3">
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

/** One setting: what it is, why it is there, and the switch that changes it. */
function SettingRow({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex items-start justify-between gap-6 py-3.5">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-xs leading-5 text-muted-foreground">{note}</span>
      </div>
      <div className="shrink-0 pt-1">{children}</div>
    </section>
  );
}

/** One action: the same row, with a button where the switch would be. */
function ActionRow({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex items-start justify-between gap-6 py-3.5">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-xs leading-5 text-muted-foreground">{note}</span>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </section>
  );
}
