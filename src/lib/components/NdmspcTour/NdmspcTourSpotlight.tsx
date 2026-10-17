/**
 * NDMSPC UI — the guided tour's spotlight.
 *
 * One step on screen at a time: the page is dimmed except for a hole over the
 * step's target, and a card beside it explains the step and moves it along.
 *
 * The tour never blocks the app — the dimming is a **highlight, not a barrier**:
 * pointer events pass through it, so the user can click and type anywhere (open
 * a dialog the step asks for, fill it in, create the room) and the tour follows
 * along. Only the card's own buttons take clicks.
 *
 * No tour dependency: the highlight is one rounded element over the target whose
 * huge shadow dims the rest of the page (a rounded hole), and the card is
 * positioned from the target's own rectangle, re-measured as the page scrolls or
 * resizes.
 */
import { PartyPopper, X } from "lucide-react";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";

import {
  getTourState,
  startToolTour,
  subscribeTour,
  subscribeWire,
  tourLabelOf,
  tourTree,
  wireBusy,
} from "../../tour";
import type { NdmspcTourPlacement, NdmspcTourStep } from "../../tour";
import { activityHosted, subscribeActivityHost } from "../../activity";
import { OVERLAY_DELAY_MS, useActivityWaits } from "../NdmspcActivityOverlay";
import InlineMarkdown from "../common/InlineMarkdown";
import { Button } from "../ui/button";

/** How far the hole extends past the target's own edges. */
const PAD = 6;

/**
 * The same, for a step the user **acts on**: the box is drawn with room for the red line\'s own inset, so
 * the line lands *outside* the control it marks. A small control (a tab, ~18 px tall) showed the line over
 * its own label when the box was only as large as the line\'s inset.
 */
const ACT_PAD = 8;
/** How thick that line is, drawn inside the box above (so it clears the element by `ACT_PAD - ACT_LINE`). */
const ACT_LINE = 2;

/**
 * How long a fresh reading follows its target, in milliseconds. A dialog takes a couple of hundred
 * milliseconds to come to rest — and it keeps moving after that: switching to a tab with a longer form
 * grows it (and a centred dialog shifts everything up as it grows), a field's own content lays out, a pad
 * fills in. `measure` drops a reading that did not move, so following for longer costs nothing while
 * nothing moves, and it is the only way the ring stays on what it points at.
 */
const SETTLE_MS = 3000;

/**
 * The dimmed stage falls behind a modal the tour is showing (a dialog it points into), in front of the
 * app's floating panels, and *above* the blocking activity dialog (`z-[10000]`) a long operation puts
 * up — a job running mid-tour must not bury the step that explains it. A select's popup sits above
 * this (`z-[10010]`), so a dropdown the tour opens is never dimmed.
 */
const STAGE_Z = "z-[10005]";

export interface NdmspcTourSpotlightProps {
  /** The step being shown. */
  step: NdmspcTourStep;
  /** Its position in the run (zero-based). */
  index: number;
  /** How many steps the run has. */
  total: number;
  /** The element to spotlight, or `null` for a centred card. */
  target: HTMLElement | null;
  /** Disable Next — a step that needs a choice made first (e.g. the right tool picked). */
  nextDisabled?: boolean;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onDone: () => void;
}

export default function NdmspcTourSpotlight({
  step,
  index,
  total,
  target,
  nextDisabled = false,
  onNext,
  onBack,
  onSkip,
  onDone,
}: NdmspcTourSpotlightProps) {
  const rect = useElementRect(target);
  // While the app is answering a run, the tour steps aside rather than floating a card over a screen that
  // is already being explained: nothing can be pointed at that the user may act on, and the app's own
  // dialog says what is happening and offers Cancel.
  //
  // A card that **holds for the run** steps aside the moment it starts; every other card stands down only
  // once the blocking dialog is really up (a wait past its own delay), so a quick call behind a card — a
  // tree expansion, a session switch — does not make it blink.
  const hosted = useSyncExternalStore(subscribeActivityHost, activityHosted, activityHosted);
  const { shown } = useActivityWaits(OVERLAY_DELAY_MS);
  const busy = useSyncExternalStore(subscribeWire, wireBusy, wireBusy);
  if (typeof document === "undefined") return null;
  if ((!hosted && shown !== null) || (step.waitForIdle === true && busy)) return null;
  const last = index >= total - 1;
  // A step the user has to act on: one the card offers no Next for (or whose Next is waiting on a choice
  // to be made), or one that hands the user an action to run. A pointer marks where to click.
  const awaitsUser = (step.next ?? true) === false || nextDisabled || step.focus !== undefined;

  return createPortal(
    <div
      className={`pointer-events-none fixed inset-0 ${STAGE_Z}`}
      role="dialog"
      aria-label={step.title}
    >
      {step.celebrate === true ? <Celebration /> : null}
      {rect === null ? (
        // A step with nothing to point at: the whole page is dimmed. A celebration is the one that
        // should not feel like a blackout — the room the user just made is behind it — so it only
        // takes the edge off, and the glow in `Celebration` carries the mood.
        <div
          className={`pointer-events-none absolute inset-0 ${
            step.celebrate === true ? "bg-black/25" : "bg-black/60"
          }`}
        />
      ) : (
        <>
          {/* A single rounded element whose huge shadow is the dimming: the "hole" it leaves is rounded
              like the outline, so no page shows through at the corners. It blocks nothing. A step the
              user has to act on is ringed in red, *inside* the hole and painted above the dimming (the
              shadows are painted in order, first on top), so the mark lands on the element itself and
              reads through the dimmed page around it. */}
          <div
            // Named, so the ring and the element it is meant to be on can be compared directly (a few
            // pixels out is not something the eye settles in a screenshot):
            // `[data-tour-ring].getBoundingClientRect()` against the target's own.
            data-tour-ring=""
            className="pointer-events-none absolute rounded-lg"
            style={{
              // The red mark is an **inset** shadow (its line is drawn inside this box), so the box a step
              // the user acts on gets has to be wider than the line's own inset — otherwise the line falls
              // inside the control and lies over its label, which is what a snug 2 px box did to a 18 px tab.
              left: rect.left - (awaitsUser ? ACT_PAD : PAD),
              top: rect.top - (awaitsUser ? ACT_PAD : PAD),
              width: rect.width + (awaitsUser ? ACT_PAD * 2 : PAD * 2),
              height: rect.height + (awaitsUser ? ACT_PAD * 2 : PAD * 2),
              boxShadow: awaitsUser
                ? `inset 0 0 0 ${ACT_LINE}px rgba(239, 68, 68, 0.95), 0 0 0 9999px rgba(0, 0, 0, 0.6)`
                : "0 0 0 9999px rgba(0, 0, 0, 0.6)",
            }}
          />
        </>
      )}
      <Callout
        step={step}
        index={index}
        total={total}
        rect={rect}
        last={last}
        nextDisabled={nextDisabled}
        onNext={onNext}
        onBack={onBack}
        onSkip={onSkip}
        onDone={onDone}
      />
    </div>,
    document.body,
  );
}

/** The celebration step's own party: a burst of pips and a pair of popping poppers. Pure CSS. */
function Celebration() {
  const palette = ["bg-primary", "bg-amber-400", "bg-emerald-400", "bg-sky-400", "bg-fuchsia-400"];
  return (
    <>
      {/* A warm glow behind the card, so the moment reads as lit rather than dimmed. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 h-[70vmin] w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/15 blur-3xl"
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            className={`absolute h-2 w-2 rounded-full ${palette[i % palette.length]} animate-ping`}
            style={{
              left: `${(i * 41) % 100}%`,
              top: `${(i * 29) % 100}%`,
              animationDelay: `${(i % 14) * 0.16}s`,
              animationDuration: `${1.5 + (i % 5) * 0.3}s`,
            }}
          />
        ))}
      </div>
      <PartyPopper
        aria-hidden
        className="absolute top-[16%] left-[18%] h-10 w-10 animate-bounce text-amber-400"
      />
      <PartyPopper
        aria-hidden
        className="absolute top-[22%] right-[16%] h-8 w-8 animate-bounce text-fuchsia-400"
        style={{ animationDelay: "0.2s" }}
      />
    </>
  );
}

/** The tours the room offers: one button each, which starts that tour (a tool may offer several). */
function TourTools() {
  const context = useSyncExternalStore(subscribeTour, getTourState).context;
  // A read-only room has no tours to start (a tour runs tools, and the link may only look).
  if (context.readOnly) return null;
  const tours = tourTree(context.tools);
  if (tours.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Guided tours</p>
      <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
        Feel free to start any of these — each one walks you through running its tool. They are also
        behind the ? next to the session, inside the room, whenever you want them again.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tours.map((entry) => (
          <Button
            key={`${entry.tool.name}#${entry.index}`}
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => startToolTour(entry.tool.name, entry.index)}
          >
            {tourLabelOf(entry)}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The step's card: heading, one paragraph, and how to move on. */
function Callout({
  step,
  index,
  total,
  rect,
  last,
  nextDisabled,
  onNext,
  onBack,
  onSkip,
  onDone,
}: {
  step: NdmspcTourStep;
  index: number;
  total: number;
  rect: DOMRect | null;
  last: boolean;
  nextDisabled: boolean;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onDone: () => void;
}) {
  return (
    <div
      className={`pointer-events-auto fixed rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-2xl ring-1 ${
        step.celebrate === true ? "ring-2 ring-primary/40" : "ring-foreground/10"
      }`}
      style={calloutStyle(rect, step.placement)}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className={`font-semibold ${step.celebrate === true ? "text-base" : "text-sm"}`}>
          {step.title}
        </h2>
        <button
          type="button"
          onClick={onSkip}
          aria-label="Skip the tour"
          className="-mt-1 -mr-1 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {/* Authored as inline markdown, the way the rest of the app's copy is: `code` for a key or a file
          name, **bold** for the control to press. */}
      <p className="mt-1 text-[12px] leading-5 break-words text-muted-foreground">
        <InlineMarkdown text={step.body} />
      </p>
      {step.celebrate === true ? <TourTools /> : null}
      <div className="mt-3 flex items-center gap-2">
        <span className="text-[10px] tracking-wide text-muted-foreground uppercase tabular-nums">
          {index + 1} / {total}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {index > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={onBack}>
              Back
            </Button>
          ) : null}
          {step.next === false ? null : last ? (
            <Button type="button" size="sm" onClick={onDone}>
              Done
            </Button>
          ) : (
            <Button type="button" size="sm" disabled={nextDisabled} onClick={onNext}>
              Next
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Where the card sits: beside the target, or centred when there is none. */
function calloutStyle(rect: DOMRect | null, placement?: NdmspcTourPlacement): CSSProperties {
  if (rect === null) {
    return {
      left: "50%",
      top: "50%",
      transform: "translate(-50%, -50%)",
      width: "min(360px, calc(100vw - 16px))",
      maxHeight: "calc(100vh - 16px)",
      overflowY: "auto",
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const margin = 12;
  const box = Math.min(360, width - 16);
  // Beside the target rather than over it or above/below: a target as tall as its pane (the pads) leaves
  // no room below or above, and the card reads better next to what it is about than squeezed under it.
  // The room it has is what the screen leaves on that side, so it is capped to it (with a floor, so it
  // scrolls rather than disappearing).
  if (placement === "left" || placement === "right") {
    const beside = placement === "left" ? rect.left : width - rect.right;
    const card = Math.max(160, Math.min(box, beside - margin * 2));
    const top = Math.max(8, Math.min(rect.top, height - 168));
    const anchor: CSSProperties =
      placement === "left" ? { right: width - rect.left + margin } : { left: rect.right + margin };
    return { ...anchor, top, width: card, maxHeight: height - top - 8, overflowY: "auto" };
  }
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - box / 2, width - box - 8));
  const below = height - rect.bottom - margin - 8;
  const above = rect.top - margin - 8;
  // Which side to sit on: what the step asked for, else the roomier one. Then the card is capped to
  // that space (with a floor, so it scrolls rather than disappearing) — never off the screen.
  let top = placement === "top" ? true : placement === "bottom" ? false : below < above;
  if ((top ? above : below) < 140 && (top ? below : above) > (top ? above : below)) top = !top;
  const room = Math.max(120, Math.min(top ? above : below, height - 24));
  return top
    ? { left, bottom: height - rect.top + margin, width: box, maxHeight: room, overflowY: "auto" }
    : { left, top: rect.bottom + margin, width: box, maxHeight: room, overflowY: "auto" };
}

/** The target's live rectangle, kept current while the page scrolls or resizes. */
function useElementRect(element: HTMLElement | null): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Measured before the browser paints, not after: a step whose target has just changed would otherwise
  // be painted once where the previous step's was, and only then move — the flicker between steps. Called
  // directly: a hook may not be passed around as a value (the React Compiler rejects it), and on the
  // server a layout effect is a no-op anyway — effects do not run there.
  useLayoutEffect(() => {
    // Nothing to measure (no target, or one that has unmounted): drop the reading. A detached element
    // reports an all-zero rectangle, which would otherwise place the card and the hole at the top-left.
    if (element === null || !element.isConnected) {
      const clear = () => setRect(null);
      clear();
      return;
    }
    let frame = 0;
    const measure = () => {
      if (!element.isConnected) {
        setRect(null);
        return;
      }
      const next = element.getBoundingClientRect();
      const value = next.width === 0 && next.height === 0 ? null : next;
      // Keep the reading when nothing moved: a fresh `DOMRect` each time is a new object, so it would
      // re-render the card and the hole for nothing — and a busy page (a job running mid-tour) produces
      // those measurements in bursts.
      setRect((current) => (sameRect(current, value) ? current : value));
    };
    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    // Measure **now**, not on the next frame: a step whose target has just changed must not be drawn
    // where the previous step's was and then jump — that reading, one frame late, is the flicker between
    // steps (most visible moving between a table's columns, each a target of its own).
    measure();
    // A target can still be **moving** when it is first seen: a dialog animates in (`translate-y-2` to its
    // place, fading as it goes) and its box settles over a couple of hundred milliseconds — with no scroll
    // and no resize to announce it, so the ring would be drawn where the element was and stay there. The
    // reading is therefore kept up until the box stops changing, or a short window closes, whichever comes
    // first (`measure` drops a reading that did not move, so this costs a render only while something does).
    const settleUntil = performance.now() + SETTLE_MS;
    const settle = () => {
      measure();
      if (performance.now() < settleUntil) frame = window.requestAnimationFrame(settle);
    };
    frame = window.requestAnimationFrame(settle);
    // `nearest` scrolls only as far as it takes to bring the target in. Centring re-scrolled the page on
    // every step, which the card (positioned from the target) read as jumping about.
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    // And the page itself: a target can be moved without being resized — a dialog grows when a tab with a
    // longer form replaces a shorter one, and everything above the change shifts with it. Watching only the
    // target would leave the ring where the element used to be.
    observer.observe(document.body);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer.disconnect();
    };
  }, [element]);

  return rect;
}

/** Whether two readings are the same rectangle (`DOMRect` is never the same object twice). */
function sameRect(a: DOMRect | null, b: DOMRect | null): boolean {
  if (a === null || b === null) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}
