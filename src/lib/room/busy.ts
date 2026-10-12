/**
 * NDMSPC UI — the room's in-flight actions, and how they read as waits.
 *
 * The room names what it is doing (see `NHttpServer::BusyActionsList`, carried on the heartbeat), so a
 * client that did not start the work can show the same wait dialog. This module holds the store the
 * app-wide overlay reads — mirroring `room/readings.ts`, for the same reason (the overlay belongs to the
 * app, not to a session) — and the pure mapping from the server's entries to the overlay's own
 * `NdmspcActivity` shape: the same label, detail and sentence the starter's `invoke` builds.
 */
import type { NdmspcActivity } from "../activity";
import { splitToolName } from "../tools";
import type { NdmspcCombinationNode } from "./types";

/** One action the room reported as in flight (what the heartbeat's `busy` carries). */
export interface NdmspcBusyAction {
  /** The request id the starter sent; the same id on both sides. */
  id: string;
  /** The handler key it runs (`ngnt/reshape`). */
  action: string;
  /** The combination node ids it acts on (empty when it names none). */
  path: string[];
  /** The HTTP verb it came in with. */
  method: string;
  /** How long it has been running, in milliseconds. */
  elapsedMs: number;
}

/** Reads the heartbeat's `busy` value, ignoring anything that is not one of our entries. */
export function busyActionsOf(value: unknown): NdmspcBusyAction[] {
  if (!Array.isArray(value)) return [];
  const out: NdmspcBusyAction[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record["id"] === "string" ? record["id"] : "";
    if (id === "") continue;
    out.push({
      id,
      action: typeof record["action"] === "string" ? record["action"] : "",
      path: Array.isArray(record["path"])
        ? record["path"].filter((value): value is string => typeof value === "string")
        : [],
      method: typeof record["method"] === "string" ? record["method"] : "POST",
      elapsedMs:
        typeof record["elapsedMs"] === "number" && Number.isFinite(record["elapsedMs"])
          ? record["elapsedMs"]
          : 0,
    });
  }
  return out;
}

/**
 * A short one-line context for a wait: the combination it acts on; "" when there is none.
 *
 * The wait names the combination by the steps' own names (the tree's labels), not by the server's node
 * ids, so it reads the same to whoever sees it — the starter's `invoke` and a viewer's remote wait both
 * come through here.
 */
export function detailOf(payload: Record<string, unknown>, roots: NdmspcCombinationNode[]): string {
  const path = Array.isArray(payload["path"])
    ? (payload["path"] as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  return path.map((id) => labelOfNode(roots, id) ?? id).join(" / ");
}

/** A node's display name: its own label, or its action's short name. */
function labelOfNode(nodes: NdmspcCombinationNode[], id: string): string | null {
  for (const node of nodes) {
    if (node.id === id) return node.label !== "" ? node.label : shortAction(node.action);
    const found = labelOfNode(node.children, id);
    if (found !== null) return found;
  }
  return null;
}

/** An action's short name (`ngnt/reshape` → `reshape`). */
function shortAction(action: string): string {
  const at = action.indexOf("/");
  return at === -1 ? action : action.slice(at + 1);
}

/** One entry's wait text — the label, detail and sentence the starter's own `invoke` builds. */
export function activityTextOf(
  entry: NdmspcBusyAction,
  roots: NdmspcCombinationNode[],
): { label: string; detail: string; describe: string } {
  // The server sends the handler key (`ngnt/reshape`); `splitToolName` reads the `/`-as-`_` tool name.
  const { group, action } = splitToolName(entry.action.replace(/\//g, "_"));
  const describe =
    entry.method === "DELETE"
      ? "Removing this from the room — it can take a while."
      : entry.method === "PATCH"
        ? "Saving this in the room — it can take a while."
        : "The room is working on this — it can take a while.";
  return {
    label: `${group === "" ? "Room" : "Tool"} · ${action}`,
    detail: detailOf({ path: entry.path }, roots),
    describe,
  };
}

/**
 * The waits to show for the room's in-flight actions.
 *
 * The entries this client did not start (its own are its `activity`, which the overlay prefers) become
 * `NdmspcActivity`, with `startedAt` derived from the server's age so the client's own clock drives the
 * elapsed readout. `cancel` is attached only for an owner (`readOnly` false): a guest's dialog offers
 * Close instead, and the server refuses a read-only cancel anyway.
 */
export function remoteActivitiesOf(
  busy: NdmspcBusyAction[],
  roots: NdmspcCombinationNode[],
  ownIds: ReadonlySet<string>,
  readOnly: boolean,
  cancel: (id: string) => void,
): NdmspcActivity[] {
  return (
    busy
      .filter((entry) => !ownIds.has(entry.id))
      .map((entry) => {
        const text = activityTextOf(entry, roots);
        return {
          id: entry.id,
          label: text.label,
          detail: text.detail,
          describe: text.describe,
          startedAt: Date.now() - entry.elapsedMs,
          ...(readOnly ? {} : { cancel: () => cancel(entry.id) }),
        };
      })
      // Oldest first, so the overlay shows the wait that has been running longest (the order a viewer
      // expects, and stable across heartbeats - `sameBusy` compares by position).
      .sort((a, b) => a.startedAt - b.startedAt)
  );
}

// --- the store the app-wide overlay reads (mirrors `room/readings.ts`) -----------------------------

let busy: NdmspcActivity[] = [];
const listeners = new Set<() => void>();

/** The room's in-flight waits, oldest first. The reference only changes when the list does. */
export function getRoomBusy(): NdmspcActivity[] {
  return busy;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeRoomBusy(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Replaces the waits — called by the session as heartbeats are sampled. */
export function publishRoomBusy(next: NdmspcActivity[]): void {
  // The same set of waits is the same state: keep the array (and each entry's `startedAt`), so a
  // heartbeat a second does not restart every elapsed readout or re-render the overlay for nothing.
  if (sameBusy(next, busy)) return;
  busy = next;
  for (const listener of listeners) listener();
}

/** Forget the waits: nothing is connected, so there is nothing to show. */
export function clearRoomBusy(): void {
  publishRoomBusy([]);
}

function sameBusy(a: NdmspcActivity[], b: NdmspcActivity[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].label !== b[i].label ||
      a[i].detail !== b[i].detail ||
      a[i].describe !== b[i].describe
    ) {
      return false;
    }
  }
  return true;
}
