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
  markTourSeen,
  nextTour,
  openHelp,
  setTourFocus,
  startToolTour,
  startTour,
  stopTour,
  subscribeTour,
  tourSeen,
} from "../../tour";
import type { NdmspcTourStep } from "../../tour";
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
  const focusSession = state.context.session;
  useEffect(() => {
    setTourFocus(currentFocus);
    setFocus(
      currentFocus === null ? null : { group: focusGroup, session: focusSession, ...currentFocus },
    );
  }, [currentFocus, focusGroup, focusSession]);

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
  // for — so a wrong choice leaves Next disabled (the step can still be left or gone back from).
  const nextDisabled =
    current?.pickGroup !== undefined && state.context.group !== current.pickGroup;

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

      // A step may move on by itself once the element it is waiting for appears — the create dialog
      // the previous step asked the user to open.
      if (current.advanceOn !== undefined) {
        const appeared = document.querySelector<HTMLElement>(`[data-tour="${current.advanceOn}"]`);
        if (appeared !== null) {
          nextTour();
          return;
        }
      }

      // An expand step moves on once the node's children appear.
      if (current.expandChildrenOf !== undefined) {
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
      if (current.waitForNext === true && nextTarget !== undefined && nextTargetThen === false) {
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
        if (element !== null) {
          hadTarget.current = true;
          setTarget(element);
        } else {
          setTarget(null);
          pending = true;
        }
      }

      if (pending) {
        tries += 1;
        if (current.await === true) {
          // It waited for something the user opened; once that goes away (the dialog was used), move
          // on. Something that never appeared just keeps waiting — nothing is blocked meanwhile.
          if (hadTarget.current) {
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
   * Ends a tour. Only the workflow tour (no group) is first-access, and only *skipping* it — not
   * finishing it — leaves Help as the way back, so a one-time pointer is worth showing there. Help is
   * then pointed at once per browser, so it never becomes a fixture.
   */
  const finish = (mark: boolean, skipped = false) => {
    const workflow = getTourState().group === "";
    if (mark && workflow) markTourSeen(version);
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

  const startTool = (tool: string) => {
    closeHelp();
    startToolTour(tool);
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
