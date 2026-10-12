/**
 * NDMSPC UI — how long a wait has been running, as the wait dialogs read it.
 *
 * Its own module because a file that exports a component may not export anything else (see
 * `react-refresh/only-export-components`): both hosts of `ActivityProgress` read the same clock, so the
 * seconds a viewer sees cannot disagree between the modal and the run dialog's panel.
 */
import { useEffect, useState } from "react";

/** Milliseconds since `startedAt`, ticking once a second while it is mounted. */
export function useElapsed(startedAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, now - startedAt);
}

/** Elapsed time, coarse: seconds under a minute, then minutes and seconds, then hours and minutes. */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}
