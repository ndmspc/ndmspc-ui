/**
 * NDMSPC UI — per-tab presence for the usage statistics.
 *
 * The router measures UI sessions and idle time from presence: a tab says `visible` when it is
 * shown and `hidden` when it is not, and repeats `visible` while the page stays visible. The router
 * pairs those reports into a session (online -> offline) and counts the hidden stretches as idle.
 *
 * Reports are best-effort: a failed one costs a data point, never the view.
 */
import type { NdmspcRoomClient } from "./NdmspcRoomClient";

/** How often a visible tab repeats itself; the router treats 3x this as stale. */
const PING_MS = 60_000;

/** Where this tab's id is remembered, so a reload continues the same session. */
const INSTANCE_KEY = "ndmspc:stats-instance";

export interface NdmspcPresenceOptions {
  /** The router client to report through. */
  client: NdmspcRoomClient;
}

/** Reports one UI tab's visibility to the router while it is started. */
export class NdmspcPresence {
  private readonly client: NdmspcRoomClient;
  private readonly instance: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  constructor(options: NdmspcPresenceOptions) {
    this.client = options.client;
    this.instance = instanceId();
  }

  /** Starts reporting: the tab is visible now, and stays visible unless it says otherwise. */
  start = (): void => {
    // A render without a browser (tests, SSR) has no session to measure.
    if (this.started || typeof window === "undefined" || typeof document === "undefined") return;
    this.started = true;
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pagehide", this.onPageHide);
    this.report(document.hidden ? "hidden" : "visible");
    this.timer = setInterval(() => {
      // A hidden tab is not idle by the ping it does not send: it already said `hidden`, and the
      // router counts from there. A visible one repeats itself so a dropped report is not a session.
      if (!document.hidden) this.report("visible");
    }, PING_MS);
  };

  /** Stops reporting and closes this tab's session. */
  stop = (): void => {
    if (!this.started) return;
    this.started = false;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") window.removeEventListener("pagehide", this.onPageHide);
    this.report("offline");
  };

  /** What this tab's presence is reported under. */
  get session(): string {
    return this.instance;
  }

  private report = (state: "visible" | "hidden" | "offline"): void => {
    void this.client.presence(state, this.instance).catch(() => {
      // Presence is a statistic: a router that refuses it (signed out, stats off, cold) must not
      // surface as an error over the rooms view.
    });
  };

  private onVisibilityChange = (): void => {
    this.report(document.hidden ? "hidden" : "visible");
  };

  private onPageHide = (): void => {
    this.report("offline");
  };
}

/** A stable id for this tab, kept across reloads in `sessionStorage`. */
function instanceId(): string {
  try {
    const stored = sessionStorage.getItem(INSTANCE_KEY);
    if (stored !== null && stored !== "") return stored;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(INSTANCE_KEY, created);
    return created;
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}
