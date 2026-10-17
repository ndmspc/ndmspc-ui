/**
 * NDMSPC UI — `NdmspcTour`.
 *
 * The in-app tutorial, mounted once near the app root. It has two surfaces:
 *
 * - a **guided tour** that spotlights the real controls and explains the room
 *   workflow step by step (shown once per browser on first access, unless
 *   `force`); and
 * - the **Help panel**, opened from the room's own Help button and from the `?` beside the group, which
 *   replays the tour
 *   and carries the tool reference generated from the room's `tools/list`.
 *
 * The tour never blocks the app — it highlights and explains, and the user does
 * the work (opening a dialog, picking a group, pressing Save & Run); the tour
 * follows along. A step may wait for something the user opens (`await`) or move
 * on by itself once it appears (`advanceOn`).
 *
 * It is generic: it knows nothing about any tool. Mount it beside the other
 * app-wide overlays; scope it with `showOn` if the workflow it teaches belongs
 * to one view.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import {
  backTour,
  buildSteps,
  closeHelp,
  getTourState,
  HELP_POINTER_GROUP,
  helpPointerSeen,
  helpPointerStep,
  markHelpPointerSeen,
  markTourFinished,
  markTourSeen,
  nextTour,
  openHelp,
  setTourFocus,
  startToolTour,
  startTour,
  stopTour,
  subscribeTour,
  subscribeWire,
  tourSeen,
  wireIdle,
} from "../../tour";
import type { NdmspcTourStep } from "../../tour";
import { getTourFormValues, needsMet, subscribeTourForm } from "../../tour/form";
import type { NdmspcAuthService } from "../../auth";
import { setFocus } from "../../explorer/state";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import NdmspcHelpPanel from "./NdmspcHelpPanel";
import NdmspcTourSpotlight from "./NdmspcTourSpotlight";

export interface NdmspcTourProps {
  /** Whether the tutorial is offered at all. Defaults to `true`. */
  enabled?: boolean;
  /** Show the guided tour on every load, ignoring the first-access memory. For testing. */
  force?: boolean;
  /** The service views this build offers, by key (the steps of absent views are dropped). */
  availableViews?: readonly string[];
  /** The view currently shown (the host's tab key), so a step can switch to its own. */
  view?: string;
  /** Asks the host to switch views before a step is shown. */
  onNavigate?: (view: string) => void;
  /** Offer the tutorial only on these views; absent, it is offered everywhere. */
  showOn?: readonly string[];
  /**
   * The views the first-access workflow tour may open by itself on. Defaults to `showOn` (or
   * everywhere). Lets the tutorial be *offered* on a view without the walkthrough popping up there —
   * e.g. reachable tool tours on a single-room tab, while the workflow tour stays on the rooms view.
   */
  autoShowOn?: readonly string[];
  /** The tour's version; bump it to show the tour again to everyone. Defaults to `1`. */
  version?: number;
  /**
   * The app's auth service, shared with the views.
   *
   * The tour is mounted beside the app's other overlays, which sit *above* the views' own
   * `NdmspcAuthProvider`s, so it cannot see their sign-in state through context alone. Hand it the
   * service and it reads the shared session and waits for the sign-in, rather than opening the
   * first-access tour over the sign-in card. Omit it in a build with no authentication.
   */
  authService?: NdmspcAuthService;
}

/** How long to wait for a step's target to appear before giving up on it. */
const TARGET_TRIES = 12;
const TARGET_RETRY_MS = 50;

/** The input types that hold text a caret can be put in. */
const TEXT_FIELDS = ["text", "search", "url", "tel", "email", "password"];

/**
 * Hands a field the caret, with what it already holds **selected** — so a card that says "paste the path
 * you copied" or "give this a name" can be followed by pressing paste or typing, with no hunting for the
 * field and nothing to clear first.
 *
 * Only a text field is touched: a card pointing at a button, a table row or a pane is about looking at it,
 * and a field the user is already in is left alone (the caret is where they put it).
 */
function lendCaret(element: HTMLElement): void {
  const field = textFieldOf(element);
  if (field === null || field === document.activeElement) return;
  // The tour's own scrolling brings the field into view; focusing must not fight it.
  field.focus({ preventScroll: true });
  field.select();
}

/** The text field an element is, when it is one a user can type in. */
function textFieldOf(element: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  if (element instanceof HTMLTextAreaElement) {
    return element.disabled || element.readOnly ? null : element;
  }
  if (!(element instanceof HTMLInputElement)) return null;
  if (element.disabled || element.readOnly) return null;
  return TEXT_FIELDS.includes(element.type) ? element : null;
}

/**
 * The tour, wrapped in the app's auth service when one is given.
 *
 * The auth state is read through context (`useOptionalNdmspcAuth`), so the body must sit inside an
 * `NdmspcAuthProvider` to see it — but the tour is mounted beside the app's overlays, above the
 * views' own providers. Given the shared service, this supplies that context; without one (a build
 * with no authentication) the body runs as before.
 */
export default function NdmspcTour({ authService, ...props }: NdmspcTourProps) {
  if (authService === undefined) return <NdmspcTourBody {...props} />;
  return (
    <NdmspcAuthProvider service={authService}>
      <NdmspcTourBody {...props} />
    </NdmspcAuthProvider>
  );
}

function NdmspcTourBody({
  enabled = true,
  force = false,
  availableViews,
  view = "",
  onNavigate,
  showOn,
  autoShowOn,
  version = 1,
}: NdmspcTourProps) {
  const state = useSyncExternalStore(subscribeTour, getTourState, getTourState);
  // The Help panel's open state lives in the store, so a room's own Help/Tour button can open it too.
  const helpOpen = state.helpOpen;

  // With a sign-in method configured, what the rooms view shows first is the sign-in card, not a room:
  // the tour holds until the user is authenticated rather than opening over a login screen. The status
  // *settling* is what matters — a configured service reports `unconfigured` (its initial snapshot)
  // before `init()` runs, so opening on that would only be undone the moment it turns to `initializing`.
  // Without a provider, or with one that offers no method, there is nothing to wait for.
  const auth = useOptionalNdmspcAuth();
  const hasSignIn = auth !== null && auth.options.length > 0;
  const pastSignIn = !hasSignIn || auth.status === "authenticated";

  // Offered only where it belongs (the rooms workflow, say) — the view gate, independent of sign-in.
  const onView = enabled && (showOn === undefined || showOn.includes(view));
  const active = onView && pastSignIn;
  // Where the first-access workflow tour may open by itself: `autoShowOn`, else where it is offered.
  const autoOn = enabled && pastSignIn && (autoShowOn ?? showOn)?.includes(view) !== false;

  // The workflow steps this build can run, for the guided tour and the replay.
  const steps = useMemo(
    () => buildSteps({ ...state.context, view }, availableViews),
    [state.context, view, availableViews],
  );

  // Auto-open once per browser, when the tutorial is offered here.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!autoOn || autoOpened.current || steps.length === 0) return;
    if (!force && tourSeen(version)) return;
    autoOpened.current = true;
    startTour(steps);
  }, [autoOn, force, version, steps]);

  // Leaving the view the tutorial belongs to ends it, so nothing lingers to pop up later. Keyed on the
  // view, not on sign-in: a transient status (a token refresh, `init()` settling) must not end a tour
  // that is legitimately on screen — it would never come back, `autoOpened` being spent.
  const wasRunning = state.running;
  useEffect(() => {
    if (!onView && wasRunning) stopTour();
  }, [onView, wasRunning]);

  // The element the current step points at. Resolving it also drives the view switch (a step's target
  // lives on its own view) and skips a step whose target never appears, so the tour never shows a card
  // with nothing to point at.
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const skipped = useRef<Set<number>>(new Set());
  const hadTarget = useRef(false);
  // The step whose field has already been handed the caret. A card about a field is read *while* the caret
  // sits there, so doing it again on every poll would undo whatever the user has typed in the meantime.
  const lentCaret = useRef("");
  // `onNavigate` is read through a ref so the resolving effect does not restart (and forget it is
  // watching for a target to go away) when the host passes a new inline handler.
  const navigate = useRef(onNavigate);
  useEffect(() => {
    navigate.current = onNavigate;
  }, [onNavigate]);
  const index = state.index;
  const current: NdmspcTourStep | undefined = state.steps[index];
  const stepCount = state.steps.length;

  // Open the current step in the Explorer: record it on the tour (`setTourFocus`), and publish it to the
  // combination state with the group and session it belongs to, so the pane opens it only while that scope
  // is the one shown — a step can never seed a form in another session. Null for a step that opens
  // nothing, so the pane returns to the user's own branch.
  const currentFocus = current?.focus ?? null;
  const focusGroup = state.context.group;
  // The session a step's form belongs to: the room's active one **only when the tour's own group has a
  // session**. The room shares one active session across its groups, and that id can outlive the session
  // it names (until the room settles after a clear), so a focus carrying it may not match the pane's
  // scope — which drops the focus and opens the step on the tool's own defaults instead of the tour's
  // arguments. Naming no session lets the step seed the form of the session it is about to start.
  const focusSession = state.context.sessionGroups.includes(focusGroup)
    ? state.context.session
    : "";
  // A tour lends the pane the step it is on **only while it is running**. Stopped — finished, skipped, or
  // left behind by a view change — it lets go: `stopTour` keeps the steps and re-zeros the index, so a
  // focus applied then would be the *first* step's, handed back as the pane's own. That is what kept the
  // open step's form on screen at the end of a tour and stopped a run from moving on to the next step.
  const running = state.running;
  // Whether the pane is holding a focus **the tour** lent it. Only that one is let go when the tour
  // stops or its scope moves: a focus somebody else set — a badge's redirect (`openToolStep`), whose
  // whole point is to seed a form in another tool — is not the tour's to clear. Clearing it left a
  // redirect's form on the tool's own defaults (the sample file) instead of the file it was opened for.
  const lentFocus = useRef(false);
  useEffect(() => {
    const focus = running ? currentFocus : null;
    if (focus === null) {
      setTourFocus(null);
      if (lentFocus.current) {
        lentFocus.current = false;
        setFocus(null);
      }
      return;
    }
    lentFocus.current = true;
    setTourFocus(focus);
    setFocus({ group: focusGroup, session: focusSession, ...focus });
  }, [running, currentFocus, focusGroup, focusSession]);

  // A step that named an object advances as soon as the drawing it asked for lands in the pads — the
  // click draws, so the tour follows to the result rather than waiting for Next. On the last step the
  // drawing is the end of the tour.
  const draws = state.draws;
  const lastDraws = useRef(draws);
  useEffect(() => {
    if (draws > lastDraws.current && current?.draw === true) {
      if (state.index >= state.steps.length - 1) stopTour();
      else nextTour();
    }
    lastDraws.current = draws;
  }, [draws, current, state.index, state.steps.length]);

  // A group step keeps its Next, but it is only enabled once the room is on the group the step asks
  // for — so a wrong choice leaves Next disabled (the step can still be left or gone back from). The same
  // for a step that requires something of the **form** a dialog is showing ("pick these four axes"): the
  // dialog publishes the form, and the button un-greys the moment the form is what the step asked for.
  const tourForm = useSyncExternalStore(subscribeTourForm, getTourFormValues);
  const nextDisabled =
    (current?.pickGroup !== undefined && state.context.group !== current.pickGroup) ||
    (current?.needs !== undefined && !needsMet(current.needs, tourForm));

  // A step that holds for a run waits on the **wire**, not on the screen: the room has been busy and is
  // quiet again, so the run this card started has finished and whatever it drew has arrived. Held by
  // subscription rather than by the polling effect below, so that a run shorter than a poll is not missed
  // — and a card that is not run's own moves on exactly as it did.
  const waitsOnWire = current?.waitForIdle === true;
  const wasBusy = useRef(false);
  useEffect(() => {
    wasBusy.current = false;
    if (!waitsOnWire) return;
    const check = () => {
      if (!wireIdle()) {
        // The run is on — the room has been busy, so its end is worth waiting for.
        wasBusy.current = true;
        return;
      }
      if (!wasBusy.current) return;
      wasBusy.current = false;
      // On the last step the run's end is the end of the tour.
      if (state.index >= state.steps.length - 1) stopTour();
      else nextTour();
    };
    check();
    const stopWatchingWire = subscribeWire(check);
    return () => {
      stopWatchingWire();
    };
  }, [waitsOnWire, index, state.index, state.steps.length]);

  useEffect(() => {
    if (!state.running || current === undefined) return;
    let cancelled = false;
    // The step after this one, and whether it already had something to point at when this step was
    // shown: a step the user runs is moved on by that target *appearing*. Read from the store rather
    // than the rendered list, so this effect does not depend on the list's identity.
    const nextTarget =
      current.waitForNext === true ? getTourState().steps[index + 1]?.target : undefined;
    const nextTargetThen =
      nextTarget === undefined
        ? null
        : document.querySelector<HTMLElement>(`[data-tour="${nextTarget}"]`) !== null;

    let tries = 0;
    let timer: number | undefined;
    // Whether the step's target has been on screen; an `await` step uses it to tell "not opened yet"
    // (keep waiting) from "opened and now closed" (move on) — the create dialog, say.
    hadTarget.current = false;

    const attempt = () => {
      if (cancelled) return;
      if (current.view !== undefined && current.view !== "" && current.view !== view) {
        navigate.current?.(current.view);
        return;
      }

      // A step that holds for the wire is not moved on by the screen: the room reports the step as soon as
      // it has taken it — which can be minutes before the work is done — so the thing this card points at
      // may go away while the run is still going. Only the wire going quiet ends it (the effect above);
      // everything the screen can say below is what moves every other card along.
      const holds = current.waitForIdle === true;

      // A step may move on by itself once the element it is waiting for appears — the create dialog
      // the previous step asked the user to open.
      if (!holds && current.advanceOn !== undefined) {
        const appeared = document.querySelector<HTMLElement>(`[data-tour="${current.advanceOn}"]`);
        if (appeared !== null) {
          nextTour();
          return;
        }
      }

      // An expand step moves on once the node's children appear.
      if (!holds && current.expandChildrenOf !== undefined) {
        const child = document.querySelector<HTMLElement>(
          `[data-tour^="tree-node:${current.expandChildrenOf}/"]`,
        );
        if (child !== null) {
          nextTour();
          return;
        }
      }

      // A step the user runs moves on once the step after it has something to point at: what the run
      // produces (the tree the file published, say) is what that step needs. Read once, when this step
      // is shown — a target already on screen was not produced by this run, so it is not the signal.
      if (
        !holds &&
        current.waitForNext === true &&
        nextTarget !== undefined &&
        nextTargetThen === false
      ) {
        if (document.querySelector<HTMLElement>(`[data-tour="${nextTarget}"]`) !== null) {
          nextTour();
          return;
        }
      }

      let pending = false;
      if (current.target === undefined) {
        setTarget(null);
      } else {
        const element = document.querySelector<HTMLElement>(`[data-tour="${current.target}"]`);
        // An element that is in the DOM but has **no box yet** is a dialog still opening: it is not on
        // screen, so the card waits for it exactly as it waits for one that is not there at all — pointing
        // at a target the user cannot see yet is how a ring ends up beside the thing it means.
        const box = element?.getBoundingClientRect();
        if (element !== null && box !== undefined && (box.width > 0 || box.height > 0)) {
          hadTarget.current = true;
          setTarget(element);
          // A card about a field hands it the caret (once), so the card's own instruction — paste the path
          // you copied, name the step — can be followed without hunting for the field first.
          if (lentCaret.current !== current.id) {
            lentCaret.current = current.id;
            lendCaret(element);
          }
        } else {
          setTarget(null);
          pending = true;
        }
      }

      if (pending) {
        tries += 1;
        if (current.await === true) {
          // It waited for something the user opened; once that goes away (the dialog was used), move
          // on. Something that never appeared just keeps waiting — nothing is blocked meanwhile. A step
          // holding for the wire is exempt: its target goes away the moment the room takes the step, and
          // that is not the run being over.
          if (!holds && hadTarget.current) {
            nextTour();
            return;
          }
        } else if (tries >= TARGET_TRIES) {
          // Not an awaiting step: give up after a moment and skip it.
          if (!skipped.current.has(index) && index < stepCount - 1) {
            skipped.current.add(index);
            nextTour();
          } else {
            setTarget(null);
          }
          return;
        }
      }

      // Keep watching while the step still expects something: its target (missing), the element it
      // advances on, or — for an `await` step — the thing the user opened, so that it going away is
      // noticed too.
      if (
        pending ||
        current.advanceOn !== undefined ||
        current.await === true ||
        current.waitForNext === true
      ) {
        timer = window.setTimeout(attempt, TARGET_RETRY_MS);
      }
    };

    attempt();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [state.running, index, current, view, stepCount]);

  /** Points at Help once, after the workflow tour was skipped — Help is then the way back to it. */
  const startHelpPointer = () => {
    markHelpPointerSeen();
    startTour([helpPointerStep()], HELP_POINTER_GROUP);
  };

  /**
   * Ends a tour. One that was walked to its **end** is remembered as finished, so the Help panel and the
   * Explorer's tours card can mark it (and the settings can forget the lot); skipping one is not
   * finishing it, and the finished mark is kept out of that path. Only the workflow tour (no group) is
   * first-access, and only *skipping* it — not finishing it — leaves Help as the way back, so a one-time
   * pointer is worth showing there. Help is then pointed at once per browser, so it never becomes a
   * fixture.
   */
  const finish = (mark: boolean, skipped = false) => {
    const { group, tourId } = getTourState();
    const workflow = group === "";
    if (mark && workflow) markTourSeen(version);
    if (mark && !skipped && tourId !== "") markTourFinished(tourId);
    stopTour();
    if (skipped && workflow && !helpPointerSeen()) startHelpPointer();
  };

  const canToolTour = state.context.connected;

  /** Starts the room workflow tour, from the panel: the rooms view's own subject. */
  const startWorkflow = () => {
    closeHelp();
    autoOpened.current = true;
    startTour(steps);
  };

  const startTool = (tool: string, index: number) => {
    closeHelp();
    startToolTour(tool, index);
  };

  // Disabled, or on a view it is not for: neither the guided tour nor the corner button is offered.
  if (!active) return null;

  return (
    <>
      <NdmspcHelpPanel
        open={helpOpen}
        onOpenChange={(next: boolean) => (next ? openHelp() : closeHelp())}
        onStartTour={startWorkflow}
        {...(canToolTour ? { onToolTour: startTool } : {})}
      />
      {state.running && current !== undefined ? (
        <NdmspcTourSpotlight
          key={current.id}
          step={current}
          index={index}
          total={stepCount}
          target={target}
          nextDisabled={nextDisabled}
          onNext={nextTour}
          onBack={backTour}
          onSkip={() => finish(true, true)}
          onDone={() => finish(true)}
        />
      ) : null}
    </>
  );
}
