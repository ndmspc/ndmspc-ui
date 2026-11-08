/**
 * NDMSPC UI — formatting helpers for the room views.
 */
import type { NdmspcRoomInfo, NdmspcRoomProfile, NdmspcRoomResources } from "../../rooms/types";

/** How a room's state reads to a user: the tone says how to draw the word. */
export type RoomStateTone = "busy" | "waiting" | "failed" | "active" | "idle" | "unknown";

/** A room's state in the view's own words, with what those words mean. */
export interface RoomStateWords {
  /** The one word for this room's state. */
  label: string;
  /** How to draw it. */
  tone: RoomStateTone;
  /** Why it reads that way, for a tooltip; the router's own reason where there is one. */
  hint: string;
}

/**
 * What one room's state is, in the words this view shows.
 *
 * The router's vocabulary is the wire's - `preparing`, `pending`, `failed`, `ready`, `not ready` - and
 * only `pending` is renamed on the way to the screen: "pending" next to "waiting" for the same
 * situation is one word too many, and waiting is what the room is doing (the scheduler has no room for
 * its pod, and it comes up by itself once there is). A room that is up reads by what it is doing
 * (`active` with pods, `idle` without), which is the one word a user acts on, and the router's reason
 * travels in the hint.
 *
 * Defined once so the table's state cell, the detail pane and the room's own info panel cannot
 * disagree about what a room is.
 */
export function roomState(room: NdmspcRoomInfo): RoomStateWords {
  // Read defensively: the wire leaves a field out when it is empty (a room's reason, its creation
  // phase), and `undefined !== ""` would otherwise read a healthy room as a failed one.
  const error = room.error ?? "";
  const phase = room.phase ?? "";
  const code = room.code ?? "";
  if (room.preparing) {
    return {
      label: "preparing",
      tone: "busy",
      hint: phase !== "" ? `being created (${phase})` : "being created",
    };
  }
  // A running pod is the strongest evidence of what a room is doing. The registry may still say
  // pending for a moment after the pod starts (or a stale push may say so): the room is active, not
  // waiting - and it must not flicker between the two.
  if (room.active) {
    return {
      label: "active",
      tone: "active",
      hint: "somebody is in it - a room with a running pod is never swept",
    };
  }
  // A room's state is what it is doing. `waiting` is the one that is not a resting state: a start was
  // requested for the room and the cluster cannot place its pod. A capacity *prediction* for an idle
  // room is an advisory (`wakeable`), not a state - the room is still idle until somebody asks it to
  // start, and its hint says whether that will have to wait.
  if (room.state === "pending") {
    return {
      label: "waiting",
      tone: "waiting",
      hint: error !== "" ? error : "waiting for cluster resources",
    };
  }
  // The state is what says a creation failed. A stale reason merged into a ready row (a push made
  // between full reads) is not one: the room is up, and its reason is no longer anything to show.
  if (room.state === "failed") {
    return {
      label: code === "container_error" ? "killed" : "failed",
      tone: "failed",
      hint: error !== "" ? error : "the room could not be created",
    };
  }
  if (room.ready) {
    // Idle, but there is nowhere to start it: the state says why, so the disabled Enter is not a
    // mystery - whether the shortage is plain capacity or another room's pods still terminating
    // (`wakeWaiting`; the hint carries that reason). Amber like a wait, because that is what it is.
    if (room.wakeable === false) {
      return {
        label: "no capacity",
        tone: "waiting",
        hint: `no pods — the cluster has no room to start it right now${
          room.wakeError !== undefined && room.wakeError !== "" ? `: ${room.wakeError}` : ""
        }`,
      };
    }
    return {
      label: "idle",
      tone: "idle",
      hint: "no pods - a room wakes when it is used, and the router deletes it when its expiry runs out",
    };
  }
  return { label: "not ready", tone: "unknown", hint: "the room is not serving" };
}

/**
 * How long a room has been waiting for cluster resources, for a pending row: `waiting 12m`.
 *
 * The router reports when the wait began (`pendingSince`) and bounds it (`pendingTtl`), so a view can
 * say more than "still waiting" - and a row that has waited most of its time reads differently from
 * one that just started.
 */
export function pendingAge(room: NdmspcRoomInfo, nowMs: number): string {
  if (room.state !== "pending" || room.pendingSince === undefined || room.pendingSince <= 0) {
    return "";
  }
  return `waiting ${formatSeconds(Math.max(0, Math.floor(nowMs / 1000) - room.pendingSince))}`;
}

/** The ceiling a room declares: its limits, or else the requests. The rooms table shows these. */
function declared(resources: NdmspcRoomResources | undefined): {
  cpu?: string;
  memory?: string;
} {
  if (resources === undefined) return {};
  const requests = resources.requests ?? {};
  const limits = resources.limits ?? {};
  // The limit is the most the room may reach, which is the cell's question; a room that declares
  // only requests still reads as what it is guaranteed.
  return { cpu: limits.cpu ?? requests.cpu, memory: limits.memory ?? requests.memory };
}

/** A room's declared ceiling as one compact cell (`2 · 2Gi`); `–` when it declares none. */
export function resourcesLabel(resources: NdmspcRoomResources | undefined): string {
  const { cpu, memory } = declared(resources);
  const parts = [cpu, memory].filter(
    (value): value is string => value !== undefined && value !== "",
  );
  return parts.length === 0 ? "–" : parts.join(" · ");
}

/**
 * One resource as the range a room may use for it (`500m → 2`), or the single
 * value a room declares on one side only; `–` when it declares none.
 */
export function resourceRange(
  resources: NdmspcRoomResources | undefined,
  name: "cpu" | "memory",
): string {
  const request = resources?.requests?.[name];
  const limit = resources?.limits?.[name];
  if (request !== undefined && limit !== undefined) return `${request} → ${limit}`;
  if (request !== undefined) return `${request} (requested)`;
  if (limit !== undefined) return `≤ ${limit}`;
  return "–";
}

/**
 * The same resources in full, for a tooltip: each one as the range it may use
 * (`cpu 500m → 2`), or the single value a room declares on one side only.
 */
export function resourcesTitle(resources: NdmspcRoomResources | undefined): string {
  if (resources === undefined) return "";
  return (["cpu", "memory"] as const)
    .map((name) => ({ name, value: resourceRange(resources, name) }))
    .filter(({ value }) => value !== "–")
    .map(({ name, value }) => `${name} ${value}`)
    .join("\n");
}

/**
 * A profile's numbers as `requests / limits` (`250m · 256Mi / 1 · 1Gi`), with only the sides it
 * declares. Empty for a profile that declares none, so a caller can leave the line out.
 */
export function profileResources(
  profiles: Record<string, NdmspcRoomProfile> | undefined,
  name: string,
): string {
  const resources = profiles?.[name]?.resources;
  if (resources === undefined) return "";

  const side = (values?: { cpu?: string; memory?: string }): string =>
    [values?.cpu, values?.memory]
      .filter((value): value is string => value !== undefined && value !== "")
      .join(" · ");

  const requests = side(resources.requests);
  const limits = side(resources.limits);
  if (requests === "" && limits === "") return "";
  if (requests !== "" && limits !== "") return `${requests} / ${limits}`;
  return requests !== "" ? `${requests} requested` : `up to ${limits}`;
}

/** A Kubernetes CPU quantity in milli-cores, for ordering sizes: `250m` → 250, `1` → 1000. */
export function cpuMillis(quantity: string): number {
  const value = Number.parseFloat(quantity);
  if (!Number.isFinite(value)) return 0;
  return quantity.trim().endsWith("m") ? value : value * 1000;
}

/**
 * The profiles a deployment offers, smallest CPU first.
 *
 * The router answers with an object, and JSON objects come back alphabetically (`large` before
 * `small`), which is the opposite of how a user reads sizes. Ties fall back to memory and then to the
 * name, so the order is always the same for the same deployment.
 */
export function profilesBySize(profiles: Record<string, NdmspcRoomProfile> | undefined): string[] {
  if (profiles === undefined) return [];
  return Object.keys(profiles).sort((left, right) => {
    const byCpu = profileCpu(profiles, left) - profileCpu(profiles, right);
    if (byCpu !== 0) return byCpu;
    const byMemory = profileMemory(profiles, left) - profileMemory(profiles, right);
    if (byMemory !== 0) return byMemory;
    return left.localeCompare(right);
  });
}

function profileCpu(profiles: Record<string, NdmspcRoomProfile>, name: string): number {
  return cpuMillis(profiles[name]?.resources?.requests?.cpu ?? "");
}

function profileMemory(profiles: Record<string, NdmspcRoomProfile>, name: string): number {
  const memory = profiles[name]?.resources?.requests?.memory ?? "";
  const value = Number.parseFloat(memory);
  if (!Number.isFinite(value)) return 0;
  const unit = memory.trim().slice(-2);
  const scale: Record<string, number> = { Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4 };
  return unit in scale ? value * scale[unit] : value;
}

/**
 * Renders an epoch-seconds timestamp as a short age (`12s ago`, `3m ago`),
 * matching `ndmspc-room-tui`'s detail pane.
 */
export function formatAge(epochSeconds: number, nowMs: number): string {
  if (epochSeconds <= 0) return "never";
  const age = Math.floor(nowMs / 1000) - epochSeconds;
  if (age < 0) return "just now";
  if (age < 60) return `${age}s ago`;
  if (age < 3600) return `${Math.floor(age / 60)}m ago`;
  if (age < 86400) return `${Math.floor(age / 3600)}h ago`;
  return `${Math.floor(age / 86400)}d ago`;
}

/**
 * How long a room has left before the router sweeps it, as a phrase that follows "expires":
 * `in 42m`, `now`, `not swept`, `unknown`.
 *
 * The router's `lastSeen` moves whenever it has evidence of the room being wanted — it was asked about
 * (an open, or a status of the room someone is looking at), or its pod was found running, which is the
 * only way it can tell that somebody is in a room at all (traffic into a room never reaches it) — and
 * its sweep deletes a room whose `lastSeen` is older than the idle TTL. So this reads "expires …,
 * unless it is asked about again or it is in use" (a room in use is never swept), and a room being
 * created or waiting for resources is never swept either. A countdown rather than a timestamp: it says
 * whether anything needs doing, and the browser's clock is not the cluster's.
 */
export function formatExpiry(lastSeen: number, ttlSeconds: number, nowMs: number): string {
  if (ttlSeconds <= 0) return "not swept"; // this deployment keeps rooms until they are closed
  if (lastSeen <= 0) return "unknown"; // never stamped: a room still being created
  const remaining = lastSeen + ttlSeconds - Math.floor(nowMs / 1000);
  // "deleted", not only "expires": an idle room is the one this happens to, and the countdown is what
  // says when - the two words belong together or the number looks like it belongs to nothing.
  return remaining <= 0 ? "deleted now" : `deleted in ${formatSeconds(remaining)}`;
}

/**
 * What to show for a room's idle TTL: `in use 12m (20:31:12)` while its pod is running, otherwise the
 * countdown to when the sweep takes it.
 *
 * The router never sweeps a room somebody is in, and a running pod is how it knows that - so a room
 * with one has no expiry to count down to, and how long it has been in use (with the clock it started)
 * is more use than a number that keeps being pushed forward. Once the pod has gone the countdown is
 * real. A room in use whose pod start the router could not read still reads `in use`: the fact is what
 * matters, and the times are what a view adds when it has them.
 */
export function roomExpiry(room: NdmspcRoomInfo, ttlSeconds: number, nowMs: number): string {
  if (!room.active) return formatExpiry(room.lastSeen, ttlSeconds, nowMs);
  if (room.activeSince <= 0) return "in use";
  return `in use ${formatSeconds(elapsedSeconds(room.activeSince, nowMs))} (${formatClock(room.activeSince)})`;
}

/**
 * The full reading behind an expiry cell, for its tooltip — so the cell stays terse while the reason
 * and the exact times stay one hover away. Wording lives here, with the cell's, so the table, the
 * detail pane and the TUI cannot drift apart.
 */
export function roomExpiryTitle(room: NdmspcRoomInfo, nowMs: number): string {
  if (room.preparing) return "creating";
  if (!room.active) return `last seen ${formatAge(room.lastSeen, nowMs)}`;
  if (room.activeSince <= 0) return "in use — the router never sweeps a room with a running pod";
  return `in use since ${formatClock(room.activeSince)} · ${formatSeconds(elapsedSeconds(room.activeSince, nowMs))} so far · never swept`;
}

/** Whole seconds since an instant, never negative (a cluster clock may be ahead of the browser's). */
function elapsedSeconds(sinceSeconds: number, nowMs: number): number {
  return Math.max(0, Math.floor(nowMs / 1000) - sinceSeconds);
}

/**
 * The instant a room's idle TTL runs out, or 0 when there is none to compute (no sweep, or a room the
 * router has never stamped).
 */
export function expiryTime(lastSeen: number, ttlSeconds: number): number {
  return ttlSeconds > 0 && lastSeen > 0 ? lastSeen + ttlSeconds : 0;
}

/**
 * The local wall-clock time of an instant, as `16:40:00`.
 *
 * Built from the parts rather than `toLocaleTimeString`, so it is the same 24-hour shape whatever the
 * browser's locale is — and the seconds are there because a countdown the user is watching (or an
 * expiry that has just passed) is checked against a clock that shows them.
 */
export function formatClock(epochSeconds: number): string {
  const at = new Date(epochSeconds * 1000);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
}

/** A duration in words: `45s`, `12m`, `1h 5m`, `2d 3h`. */
function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400)
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

/** Copies text to the clipboard; returns `false` when the API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard blocked (insecure origin, no permission): report failure.
  }
  return false;
}

/** Triggers a browser download of a JSON document. */
export function downloadJson(filename: string, document: unknown): void {
  const blob = new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Triggers a browser download of a text document — a combination written out as a macro, say. */
export function downloadText(filename: string, text: string, type = "text/plain"): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Triggers a browser download of a binary document — an exported STL, say. */
export function downloadBinary(
  filename: string,
  bytes: Uint8Array | ArrayBuffer,
  type = "application/octet-stream",
): void {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
