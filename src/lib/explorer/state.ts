/**
 * NDMSPC UI — the combination working state.
 *
 * One small module store (shaped like `tour/store.ts`) for what the Analysis view is doing in **this
 * browser**: the branch picked per session, the steps configured but not yet created, the step a tour
 * asked to open, the shown view, and each session's pad arrangement. The room's tree stays the
 * authority for what *exists* (see `room/`); this holds only the working state laid over it.
 *
 * Three rules keep two sessions (or two groups) from ever mixing:
 *
 * 1. **One record per session** — {@link NdmspcSessionWork} carries a session's pick, drafts, reveal
 *    and pad *together*, so no shape exists that blends one session's pick with another's drafts. The
 *    key is the session id (the root node), unique within a room; a group with no session yet is keyed
 *    by its group.
 * 2. **One resolution** — {@link resolvePath} trims a stored pick to the nodes that exist, so the
 *    derived branch can never dangle when the room's tree moves under it.
 * 3. **Scope is a React key** — the pane that reads this mounts with a `key` of its scope, so a scope
 *    change remounts it and no local state survives. (Enforced by the caller; see `NdmspcExplorer`.)
 *
 * Every action takes the {@link NdmspcCombinationScope} it acts on, so a write never depends on which
 * session happens to be shown.
 */
import type { NdmspcPadLayoutPatch } from "../components/NdmspcViewport";
import type { NdmspcCombinationNode } from "../room/types";
import type { StackDraft } from "./stack";

/** The scope a piece of working state belongs to: the group, and the session (root id; "" = none yet). */
export interface NdmspcCombinationScope {
  /** The tool group. */
  group: string;
  /** The session's root node id, or "" for a group that has no session yet. */
  session: string;
}

/** Everything one session's working state holds — kept together so it cannot be blended with another's. */
export interface NdmspcSessionWork {
  /** The group the session belongs to (its root action's group). */
  group: string;
  /**
   * The picked branch's node ids, root first — an intent, resolved by {@link resolvePath}. Absent when
   * the session has not been picked at all (so the branch is seeded from the room); an **empty** array
   * is a deliberate fresh root step, which is why the two are told apart.
   */
  pick?: string[];
  /** The steps the user saved in the pane but the room does not have yet, by level. */
  drafts: Record<number, StackDraft>;
  /** Whether to reveal one fresh form below the deepest node (a step's **+**, or **New step**). */
  reveal: boolean;
  /** This session's pad arrangement, when the pad view has set one. */
  pad?: NdmspcPadLayoutPatch;
}

/** The step a tour asks the pane to open, carrying its own scope so it can never apply elsewhere. */
export interface NdmspcCombinationFocus {
  /** Applies only to this group. */
  group: string;
  /** Applies only to this session ("" = a group that has no session yet). */
  session: string;
  /** The action to describe, as a handler key (`browser/open`). */
  action: string;
  /** The values to open the fresh form with. */
  params?: Record<string, unknown>;
}

/** What the Analysis view holds in this browser. */
export interface NdmspcCombinationState {
  /** The room the state belongs to; "" until bound. */
  room: string;
  /** The working state, one record per session. */
  bySession: Record<string, NdmspcSessionWork>;
  /** Which view the room pane shows. */
  view: "tools" | "explorer";
  /** The step a tour asked to open, or null. Transient (never saved). */
  focus: NdmspcCombinationFocus | null;
  /** Whether anything changed since the last {@link saveCombinationState}. */
  dirty: boolean;
}

const EMPTY: NdmspcCombinationState = Object.freeze({
  room: "",
  bySession: {},
  view: "explorer",
  focus: null,
  dirty: false,
});

let state: NdmspcCombinationState = EMPTY;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Current state; the reference only changes when the state does. */
export function getCombinationState(): NdmspcCombinationState {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeCombinationState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function commit(patch: Partial<NdmspcCombinationState>): void {
  state = Object.freeze({ ...state, ...patch });
  notify();
}

/**
 * The key a scope's work is stored under. The session id alone when there is one (unique within a
 * room); the group when there is none, prefixed so the two can never collide.
 */
function keyOf(scope: NdmspcCombinationScope): string {
  return scope.session === "" ? `g:${scope.group}` : `s:${scope.session}`;
}

/** The stored work for a scope within a given state (a fresh record when there is none). */
export function sessionWorkOf(
  current: NdmspcCombinationState,
  scope: NdmspcCombinationScope,
): NdmspcSessionWork {
  return current.bySession[keyOf(scope)] ?? { group: scope.group, drafts: {}, reveal: false };
}

/** The stored work for a scope, or a fresh record for it. */
function workOf(scope: NdmspcCombinationScope): NdmspcSessionWork {
  return sessionWorkOf(state, scope);
}

/** Replace one scope's record, and nothing else. */
function setWork(
  scope: NdmspcCombinationScope,
  work: NdmspcSessionWork,
  patch: Partial<NdmspcCombinationState> = {},
): void {
  commit({ bySession: { ...state.bySession, [keyOf(scope)]: work }, dirty: true, ...patch });
}

/**
 * The scope a branch belongs to: its own root when it has one, else the scope's session.
 *
 * A branch is always rooted at its session, and a run that starts a **new root** starts a new session —
 * so the work must be recorded under that root, not under the session that happened to be shown when the
 * run was dispatched. Otherwise a new session's pick would be filed under the previous one.
 */
function workScope(scope: NdmspcCombinationScope, path: string[]): NdmspcCombinationScope {
  const session = path[0];
  if (session === undefined || session === scope.session) return scope;
  return { group: scope.group, session };
}

/**
 * Point the store at a room: reset and load its saved state the first time a room is seen (and again
 * when the room changes). Idempotent for the same room, so a StrictMode remount does not drop work.
 */
export function bindCombinationState(room: string): void {
  if (room === state.room) return;
  const saved = loadSavedState(room);
  state = Object.freeze({
    room,
    bySession: saved?.bySession ?? {},
    view: saved?.view ?? "explorer",
    focus: null,
    dirty: false,
  });
  notify();
}

/** Forget the working state (a room was left). */
export function resetCombinationState(): void {
  state = EMPTY;
  notify();
}

/** The user picked a configuration: that branch, and nothing saved below or ahead of it. */
export function pick(scope: NdmspcCombinationScope, path: string[]): void {
  const target = workScope(scope, path);
  setWork(
    target,
    { ...workOf(target), pick: [...path], drafts: {}, reveal: false },
    { focus: null },
  );
}

/**
 * Ask for a step that does not exist at `depth`: pick the branch up to it and reveal a fresh form.
 *
 * `path` is the branch as it is being shown (the resolved pick), since the stored pick alone may be a
 * seed rather than something the user chose.
 */
export function newStep(scope: NdmspcCombinationScope, path: string[], depth: number): void {
  const target = workScope(scope, path);
  const work = workOf(target);
  setWork(target, {
    ...work,
    pick: path.slice(0, depth),
    drafts: withoutSavedFrom(work.drafts, depth),
    reveal: true,
  });
}

/** Ask for the next step under `depth`: pick down to it and reveal a fresh form below. */
export function addNext(scope: NdmspcCombinationScope, path: string[], depth: number): void {
  const target = workScope(scope, path);
  const work = workOf(target);
  setWork(target, {
    ...work,
    pick: path.slice(0, depth + 1),
    drafts: withoutSavedFrom(work.drafts, depth + 1),
    reveal: true,
  });
}

/** Hold a step's configuration (a save does not run it). */
export function saveDraft(
  scope: NdmspcCombinationScope,
  depth: number,
  action: string,
  values: Record<string, unknown>,
): void {
  const work = workOf(scope);
  setWork(scope, { ...work, drafts: { ...work.drafts, [depth]: { action, values } } });
}

/**
 * A run grew the branch: move to the path the server resolved, drop the drafts it consumed, and carry
 * the steps that hung below the replaced node (`carried`). Does **not** clear the tour's focus.
 */
export function advance(
  scope: NdmspcCombinationScope,
  next: string[],
  carried: Record<number, StackDraft> = {},
): void {
  const target = workScope(scope, next);
  const work = workOf(target);
  const created = next.length - 1;
  const bySession = { ...state.bySession };
  // A run that starts a **new root** leaves the session it was dispatched from: the drafts it carried
  // into the new one are consumed, so they must not linger on the old session as saved-but-unrun steps.
  if (keyOf(target) !== keyOf(scope)) {
    const source = state.bySession[keyOf(scope)];
    if (source !== undefined && Object.keys(source.drafts).length > 0) {
      bySession[keyOf(scope)] = { ...source, drafts: {} };
    }
  }
  bySession[keyOf(target)] = {
    ...work,
    pick: [...next],
    drafts: { ...deeperThan(work.drafts, created), ...carried },
    reveal: true,
  };
  commit({ bySession, dirty: true });
}

/** Remember this session's pad arrangement. */
export function setPadLayout(scope: NdmspcCombinationScope, patch: NdmspcPadLayoutPatch): void {
  const work = workOf(scope);
  setWork(scope, { ...work, pad: { ...work.pad, ...patch } });
}

/** The stored pad arrangement for a session. */
export function padLayoutOf(scope: NdmspcCombinationScope): NdmspcPadLayoutPatch {
  return workOf(scope).pad ?? {};
}

/** Show the tools or the explorer. */
export function setView(view: "tools" | "explorer"): void {
  commit({ view, dirty: true });
}

/** The step a tour asks the pane to open, or null to leave the pane to the user. */
export function setFocus(focus: NdmspcCombinationFocus | null): void {
  commit({ focus });
}

/** Whether a focus applies to a scope: its group matches, and its session (or none) matches. */
export function focusApplies(
  focus: NdmspcCombinationFocus | null,
  scope: NdmspcCombinationScope,
): boolean {
  if (focus === null || focus.group !== scope.group) return false;
  return focus.session === "" || focus.session === scope.session;
}

/**
 * The branch to show for a session.
 *
 * A stored pick (even an **empty** one — a deliberate "fresh root step") wins, trimmed to the nodes
 * that exist; an absent pick falls back to the room's live chain when it is this session, else the
 * session root. Never dangles.
 */
export function resolvePath(
  session: string,
  pick: string[] | undefined,
  roots: NdmspcCombinationNode[],
  active: string[],
): string[] {
  if (pick !== undefined) {
    // Nothing picked at the root means the user asked for a fresh step there, not the seeded branch.
    if (pick.length === 0) return [];
    const fromPick = trimToTree(session, pick, roots);
    if (fromPick !== null) return fromPick;
  }
  const seed = active.length > 0 && active[0] === session ? active : [session];
  return trimToTree(session, seed, roots) ?? [];
}

/** `path` trimmed to the longest prefix that exists in the tree, or null when it resolves to nothing. */
function trimToTree(
  session: string,
  path: string[],
  roots: NdmspcCombinationNode[],
): string[] | null {
  if (session === "" || path.length === 0 || path[0] !== session) return null;
  const out: string[] = [];
  let siblings = roots;
  for (const id of path) {
    const node = siblings.find((one) => one.id === id);
    if (node === undefined) break;
    out.push(id);
    siblings = node.children;
  }
  return out.length > 0 ? out : null;
}

/** The saved steps still ahead of `depth`: changing a level discards the ones saved under it. */
export function withoutSavedFrom(
  drafts: Record<number, StackDraft>,
  depth: number,
): Record<number, StackDraft> {
  const next: Record<number, StackDraft> = {};
  for (const [key, value] of Object.entries(drafts)) {
    const at = Number(key);
    if (at < depth) next[at] = value;
  }
  return next;
}

/** The saved steps below `depth`: the tail a run at `depth` has not consumed. */
export function deeperThan(
  drafts: Record<number, StackDraft>,
  depth: number,
): Record<number, StackDraft> {
  const next: Record<number, StackDraft> = {};
  for (const [key, value] of Object.entries(drafts)) {
    const at = Number(key);
    if (at > depth) next[at] = value;
  }
  return next;
}

/** What a saved room state holds. */
export interface NdmspcSavedCombinationState {
  /** Format version. */
  v: 1;
  /** When it was written (epoch ms). */
  savedAt: number;
  /** The view that was showing. */
  view: "tools" | "explorer";
  /** The working state, per session. */
  bySession: Record<string, NdmspcSessionWork>;
}

const STORAGE_PREFIX = "ndmspc.state.";

function keyOfRoom(room: string): string {
  return room === "" ? "" : `${STORAGE_PREFIX}${room}`;
}

/** Whether a state was ever saved for a room. */
export function hasSavedState(room: string): boolean {
  return readStored(keyOfRoom(room)) !== "";
}

/** Save the working state for the bound room; true when it was stored. */
export function saveCombinationState(): boolean {
  if (state.room === "") return false;
  const document: NdmspcSavedCombinationState = {
    v: 1,
    savedAt: Date.now(),
    view: state.view,
    bySession: state.bySession,
  };
  const stored = writeStored(keyOfRoom(state.room), JSON.stringify(document));
  if (stored) commit({ dirty: false });
  return stored;
}

/** The saved state for a room, or null when there is none (or it is not the shape it should be). */
export function loadSavedState(
  room: string,
): { view: "tools" | "explorer"; bySession: Record<string, NdmspcSessionWork> } | null {
  return savedFrom(parseSaved(readStored(keyOfRoom(room))));
}

/** Parse a stored string, or null when it is empty or not JSON. */
function parseSaved(text: string): unknown {
  if (text === "") return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return parsed;
}

/** Read (and validate) a parsed saved document; a malformed entry is dropped, not the whole state. */
function savedFrom(
  value: unknown,
): { view: "tools" | "explorer"; bySession: Record<string, NdmspcSessionWork> } | null {
  const record = asRecord(value);
  if (record === null || record["v"] !== 1) return null;
  const raw = asRecord(record["bySession"]);
  if (raw === null) return null;
  const bySession: Record<string, NdmspcSessionWork> = {};
  for (const [key, entry] of Object.entries(raw)) {
    const work = workFrom(entry);
    if (work !== null) bySession[key] = work;
  }
  return { view: record["view"] === "tools" ? "tools" : "explorer", bySession };
}

/** Read one session's saved work, or null when it is not usable. */
function workFrom(value: unknown): NdmspcSessionWork | null {
  const record = asRecord(value);
  if (record === null) return null;
  const drafts: Record<number, StackDraft> = {};
  const rawDrafts = asRecord(record["drafts"]);
  if (rawDrafts !== null) {
    for (const [key, draft] of Object.entries(rawDrafts)) {
      const parsed = draftFrom(draft);
      const depth = Number(key);
      if (parsed !== null && Number.isInteger(depth)) drafts[depth] = parsed;
    }
  }
  const pad = asRecord(record["pad"]);
  // A pick the saved document holds is kept even when it is empty (a deliberate fresh root step); a
  // record that carries none is left unpicked, so the branch is seeded from the room again.
  const rawPick = record["pick"];
  return {
    group: typeof record["group"] === "string" ? record["group"] : "",
    ...(Array.isArray(rawPick)
      ? { pick: rawPick.filter((id): id is string => typeof id === "string") }
      : {}),
    drafts,
    reveal: record["reveal"] === true,
    ...(pad === null ? {} : { pad: pad as NdmspcPadLayoutPatch }),
  };
}

/** Read one saved step, or null when it carries no action. */
function draftFrom(value: unknown): StackDraft | null {
  const record = asRecord(value);
  if (record === null) return null;
  const action = typeof record["action"] === "string" ? record["action"] : "";
  if (action === "") return null;
  return { action, values: asRecord(record["values"]) ?? {} };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** A value remembered under a key, or "" when there is none (or no storage to ask). */
function readStored(key: string): string {
  if (key === "") return "";
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(key);
  } catch {
    value = null;
  }
  return value ?? "";
}

/** Remember a value under a key; true when it was stored. */
function writeStored(key: string, value: string): boolean {
  if (key === "") return false;
  let stored = false;
  try {
    window.localStorage.setItem(key, value);
    stored = true;
  } catch {
    stored = false;
  }
  return stored;
}
