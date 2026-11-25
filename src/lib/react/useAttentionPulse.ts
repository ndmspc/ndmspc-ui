import { useEffect, useState } from "react";

/**
 * Whether an attention pulse should still be showing.
 *
 * `active` says the control has something to draw the eye to — a disconnected room, a list with
 * nothing in it. The pulse then runs for `durationMs`, after `delayMs`, and stops: it is a nudge,
 * not a state, so it must not keep flashing for as long as the condition lasts. A condition that
 * goes away and comes back pulses again.
 */
export function useAttentionPulse(active: boolean, durationMs: number, delayMs = 0): boolean {
  // Only the timers move it: the effect sets neither "on" nor "off" on its own, so a render never
  // schedules another one just to keep two copies of `active` in step.
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    if (!active) return;
    let stop: number | undefined;
    const start = window.setTimeout(() => {
      setShowing(true);
      stop = window.setTimeout(() => setShowing(false), durationMs);
    }, delayMs);
    return () => {
      window.clearTimeout(start);
      if (stop !== undefined) window.clearTimeout(stop);
      setShowing(false);
    };
  }, [active, durationMs, delayMs]);
  // A control that is no longer asking for attention never pulses, whatever a cleared timer left
  // behind: the condition is part of the answer, not a mirror of it.
  return active && showing;
}
