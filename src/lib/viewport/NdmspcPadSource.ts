/**
 * NDMSPC UI — `NdmspcPadSource`.
 *
 * The piece between the wire and the viewport: it turns what a room sends into the pads a viewport
 * draws, and reports an object's action back to the caller.
 *
 * - `handle(payload)` reads one frame's `payload` and folds it in: the envelopes a tool writes under
 *   `payload.pad` — one, or a list of them — each naming the pad to fill, the renderer to draw with
 *   (`kind`), what to draw (`value`), its `options`, the tab `label`, and the `handlers` a click on it
 *   means. That is the whole vocabulary: a tool the viewport has never heard of shows up here without
 *   a change in this file. A payload with no envelope is ignored.
 * - `show(padId, object, …)`, `setLayout` and `clear` let a caller direct objects itself, without a
 *   server: the viewport is equally usable as a plain display.
 * - `dispatch(action, args)` hands an object's action on — the room session, in a wired view.
 *
 * `getState()`/`subscribe()` make it a store (see `useNdmspcViewport`), and the value it returns is
 * frozen, so React's `useSyncExternalStore` is happy with it.
 */
import { NDMSPC_DEFAULT_PAD, padNumberOf } from "./types";
import type {
  NdmspcActionReporter,
  NdmspcPad,
  NdmspcPadLayout,
  NdmspcPadTab,
  NdmspcRenderAction,
  NdmspcRenderHandlers,
  NdmspcRenderable,
} from "./types";

/** Options for {@link NdmspcPadSource}. */
export interface NdmspcPadSourceOptions {
  /** The layout to start from. */
  layout?: NdmspcPadLayout;
  /** Where an object's action goes; without one, `dispatch` records that it had nowhere to go. */
  dispatch?: NdmspcActionReporter;
  /** The pad an object with no target goes to. Defaults to `pad1`; the layout's `targetPad` wins. */
  defaultPad?: string;
  /** The tab an object with no target goes to. Defaults to `main`. */
  defaultTab?: string;
  /**
   * Whether a new pad keeps a tab per drawing (`true`, the default) or replaces the previous tab
   * (`false`) — one drawing at a time. A pad's own `addTabs` overrides it once the user has toggled it.
   */
  defaultAddTabs?: boolean;
}

/** What a viewport draws, plus where the last object arrived and the last complaint. */
export interface NdmspcPadSnapshot {
  layout: NdmspcPadLayout;
  /** The pad and tab the last object went to, so a view can follow the stream. */
  active?: { padId: string; tabId: string };
  /** Why an action could not be carried out; empty when none. */
  error: string;
}

/** One object, and where it belongs. */
interface Placement {
  padId: string;
  tabId: string;
  tabLabel: string;
  object: NdmspcRenderable;
  /** `replace` overwrites the tab; `append` adds one (a drill-down that keeps what came before). */
  mode: "replace" | "append";
  /** Whether the pad should drop what it was showing first (the object replaces the pad's own). */
  replace: boolean;
}

export class NdmspcPadSource {
  private layout: NdmspcPadLayout;
  private active: { padId: string; tabId: string } | undefined;
  private error = "";
  private readonly dispatchFn: NdmspcActionReporter | undefined;
  private readonly defaultPad: string;
  private readonly defaultTab: string;
  /** Whether a freshly created pad keeps a tab per drawing (see {@link NdmspcPadSourceOptions}). */
  private defaultAddTabs: boolean;
  private snapshot: NdmspcPadSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(options: NdmspcPadSourceOptions = {}) {
    this.layout = options.layout ?? { pads: [] };
    this.dispatchFn = options.dispatch;
    this.defaultPad = options.defaultPad ?? NDMSPC_DEFAULT_PAD;
    this.defaultTab = options.defaultTab ?? "main";
    this.defaultAddTabs = options.defaultAddTabs ?? true;
    this.snapshot = this.rebuild();
  }

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcPadSnapshot => this.snapshot;

  /** Subscribes to changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Read one websocket payload (a frame's `payload`).
   *
   * A payload that carries nothing to show is ignored, so the source can be handed every frame.
   */
  handle(payload: unknown): void {
    if (!isRecord(payload)) return;
    const pad = this.padInHand();
    const placements = placementsOf(payload, pad, this.defaultTab);
    if (placements.length === 0) return;

    // A **logstream** is a live feed, not a claim on the pad: it updates a log the pad already shows, and
    // never starts one beside a drawing. A tool that drew (a graph, a histogram) owns the pad until a run
    // takes it back explicitly (`replace`) — without this, every push of a live log either wiped the
    // drawing or joined it as a second tab, depending on what arrived last.
    const applicable = placements.filter((placement) => {
      if (placement.object.kind !== "logstring" || placement.replace) return true;
      const objects = (
        this.layout.pads.find((one) => one.id === placement.padId)?.tabs ?? []
      ).flatMap((tab) => tab.objects);
      return objects.length === 0 || objects.some((object) => object.kind === "logstring");
    });
    if (applicable.length === 0) return;

    // A pad that does not keep tabs — or a drawing that says `replace` — starts from nothing: its
    // previous tabs are dropped once, before this payload's placements go in, so it holds only what the
    // drawing asked for instead of accumulating a tab per drawing.
    const replacePads = new Set(
      applicable.filter((placement) => placement.replace).map((placement) => placement.padId),
    );
    for (const padId of new Set(applicable.map((placement) => placement.padId))) {
      const target = this.layout.pads.find((one) => one.id === padId);
      if (target === undefined || target.tabs.length === 0) continue;
      if (target.addTabs !== false && !replacePads.has(padId)) continue;
      this.layout = {
        ...this.layout,
        pads: this.layout.pads.map((one) => (one.id === padId ? { ...one, tabs: [] } : one)),
      };
    }

    // One object in a pad is "show me this": a click draws a single object, and the pad has to
    // switch to it — even when its tab is one that is already there, so clicking an object again brings
    // it back up. Several objects in one pad (a map's layers) are one showing: only the **first** may
    // move the pad, and only when it is a tab that was not there, so re-drawing the same layers never
    // pulls the user off the tab they chose — or when the drawing asks to be shown (`reveal`), which is
    // how a drill opens the deeper layer it went into even though that tab was already on the pad.
    const revealFirst = payload["reveal"] === true;
    const perPad = new Map<string, number>();
    for (const placement of applicable) {
      perPad.set(placement.padId, (perPad.get(placement.padId) ?? 0) + 1);
    }

    const taken = new Set<string>();
    for (const placement of applicable) {
      const solo = (perPad.get(placement.padId) ?? 0) === 1;
      const first = !taken.has(placement.padId);
      taken.add(placement.padId);
      const known = (this.layout.pads.find((one) => one.id === placement.padId)?.tabs ?? []).some(
        (tab) => tab.id === placement.tabId,
      );
      this.placeInto(placement, solo || (first && (revealFirst || !known)));
    }
    // In rotate mode the pads take turns: the one used hands over to the next selected pad.
    if (applicable.some((placement) => placement.padId === pad)) this.handOver(pad);
    this.publish();
  }

  /**
   * Show an object in a pad.
   * @param padId The pad to show it in.
   * @param object The object to draw.
   * @param options The tab to use (`tabId`), what to call it (`label`), whether to add a tab
   *        (`append`) rather than replace the one with that id, and whether the pad should drop what it
   *        was showing first (`replace`).
   */
  show(
    padId: string,
    object: NdmspcRenderable,
    options: { tabId?: string; label?: string; append?: boolean; replace?: boolean } = {},
  ): void {
    const label = options.label ?? object.label ?? object.kind;
    this.place({
      padId,
      tabId: options.tabId ?? slug(label),
      tabLabel: label,
      object,
      mode: options.append === true ? "append" : "replace",
      replace: options.replace === true,
    });
  }

  /** Replace the whole layout. */
  setLayout(layout: NdmspcPadLayout): void {
    this.layout = layout;
    this.publish();
  }

  /**
   * Restate a session's drawings from scratch, keeping the tab each pad is showing.
   *
   * A replay is the room reading its drawings back — a state frame, a session re-subscribed — and not the
   * reader moving, so it must not put them back on the first layer: that is the tab they clicked away
   * from. A tab the replay no longer carries falls back to whatever the placements themselves showed.
   */
  replay(envelopes: unknown[]): void {
    const shownTab = new Map(this.layout.pads.map((pad) => [pad.id, pad.activeTabId]));
    this.layout = { ...this.layout, pads: [] };
    if (envelopes.length > 0) this.handle({ pad: envelopes });
    else this.publish();

    const kept = new Map<string, string>();
    const pads = this.layout.pads.map((pad) => {
      const tabId = shownTab.get(pad.id);
      if (tabId === undefined || !pad.tabs.some((tab) => tab.id === tabId)) return pad;
      kept.set(pad.id, tabId);
      return { ...pad, activeTabId: tabId };
    });
    if (kept.size === 0) return;

    this.layout = { ...this.layout, pads };
    const activeTab = this.active === undefined ? undefined : kept.get(this.active.padId);
    if (this.active !== undefined && activeTab !== undefined) {
      this.active = { padId: this.active.padId, tabId: activeTab };
    }
    this.publish();
  }

  /**
   * Pin which tab a pad shows, without changing what it holds. A placement does this for what it puts
   * on screen; a caller does it when the user picks a tab (the pad reports it through
   * `onActiveTabChange`), so the pad and the source never disagree about what is shown.
   */
  setActiveTab(padId: string, tabId: string): void {
    const pads = this.layout.pads.map((pad) =>
      pad.id === padId ? { ...pad, activeTabId: tabId } : pad,
    );
    this.layout = { ...this.layout, pads };
    this.active = { padId, tabId };
    this.publish();
  }

  /** Whether a pad keeps a tab per drawing (`true`) or replaces the previous one (`false`). */
  setPadAddTabs(padId: string, addTabs: boolean): void {
    this.layout = {
      ...this.layout,
      pads: this.layout.pads.map((pad) => (pad.id === padId ? { ...pad, addTabs } : pad)),
    };
    this.publish();
  }

  /** The default a **new** pad starts from (a group's rule); pads already created are left alone. */
  setDefaultAddTabs(addTabs: boolean): void {
    this.defaultAddTabs = addTabs;
  }

  /**
   * Remove one tab from a pad. If it was the shown one, the next tab (or none) is shown instead; a
   * pad whose last tab is closed stays, emptied, in its cell.
   */
  closeTab(padId: string, tabId: string): void {
    const pad = this.layout.pads.find((entry) => entry.id === padId);
    if (pad === undefined || !pad.tabs.some((tab) => tab.id === tabId)) return;

    const tabs = pad.tabs.filter((tab) => tab.id !== tabId);
    const activeTabId =
      pad.activeTabId !== undefined && pad.activeTabId !== tabId ? pad.activeTabId : tabs[0]?.id;

    this.layout = {
      ...this.layout,
      pads: this.layout.pads.map((entry) =>
        entry.id === padId ? { ...entry, tabs, activeTabId } : entry,
      ),
    };
    if (this.active?.padId === padId && this.active.tabId === tabId) {
      this.active = activeTabId === undefined ? undefined : { padId, tabId: activeTabId };
    }
    this.publish();
  }

  /**
   * Forget what is shown. The pads themselves stay — emptied, in their cells, with the grid and its
   * toolbar — so a viewer can still shape the grid for what comes next, and `Load defaults` (or the
   * next payload) can fill them again. Only the content goes.
   * @param padId The pad to empty; without one, every pad is.
   */
  clear(padId?: string): void {
    this.layout = {
      ...this.layout,
      pads: this.layout.pads.map((pad) =>
        padId === undefined || pad.id === padId
          ? { ...pad, tabs: [], activeTabId: undefined }
          : pad,
      ),
    };
    if (padId === undefined || this.active?.padId === padId) this.active = undefined;
    this.publish();
  }

  /**
   * Carry out an object's action (or record that there is nowhere to carry it out).
   *
   * Bound, so it can be handed straight to a viewport's `onAction`.
   */
  dispatch = (action: NdmspcRenderAction, args?: Record<string, unknown>): void => {
    if (this.dispatchFn === undefined) {
      this.error = `${action.method} ${action.path}: no dispatch handler is wired up`;
      this.publish();
      return;
    }
    this.error = "";
    this.dispatchFn(action, args);
  };

  /**
   * The pad an object that names none of its own goes to: the one in hand, or — in `rotate` mode —
   * the selected pad whose turn it is.
   */
  private padInHand(): string {
    const turning = this.turningPads();
    if (turning === undefined) return this.layout.targetPad ?? this.defaultPad;
    const wanted = this.layout.targetPad ?? "";
    return turning.includes(wanted) ? wanted : turning[0];
  }

  /** The pads that take turns, when the layout is in `rotate` mode and has any. */
  private turningPads(): string[] | undefined {
    if (this.layout.mode !== "rotate") return undefined;
    const pads = this.layout.rotatePads ?? [];
    return pads.length === 0 ? undefined : pads;
  }

  /** Hand the turn over to the next selected pad. */
  private handOver(used: string): void {
    const turning = this.turningPads();
    if (turning === undefined) return;
    const index = turning.indexOf(used);
    const next = turning[(index + 1) % turning.length];
    if (next !== undefined && next !== this.layout.targetPad) {
      this.layout = { ...this.layout, targetPad: next };
    }
  }

  private place(placement: Placement): void {
    this.placeInto(placement, true);
    this.publish();
  }

  /**
   * Fold one object in, without telling anyone yet (a payload may bring several). `reveal` is whether
   * the pad follows it — decided by {@link handle}, which knows whether the payload put one object in
   * the pad ("show me this", always shown) or several (a showing whose tab the user keeps).
   */
  private placeInto(placement: Placement, reveal: boolean): void {
    const { padId, tabId, tabLabel, object, mode } = placement;
    const pads = [...this.layout.pads];
    const index = pads.findIndex((pad) => pad.id === padId);

    if (index === -1) {
      pads.push({
        id: padId,
        title: padId,
        tabs: [{ id: tabId, label: tabLabel, objects: [object] }],
        // Only when it differs from the default: `undefined` already reads as "adds tabs".
        ...(this.defaultAddTabs ? {} : { addTabs: false }),
        ...(reveal ? { activeTabId: tabId } : {}),
      });
    } else {
      const pad = pads[index];
      const tabs = withTab(pad.tabs, tabId, tabLabel, object, mode);
      // An appended tab has a fresh id and sits last; a replaced one is the tab the placement names.
      const shown = reveal ? (mode === "append" ? tabs[tabs.length - 1]?.id : tabId) : undefined;
      pads[index] = {
        ...pad,
        tabs,
        ...(shown === undefined ? {} : { activeTabId: shown }),
      };
    }

    this.layout = { ...this.layout, pads: orderPads(pads) };
    this.active = { padId, tabId };
    this.publish();
  }

  private publish(): void {
    this.snapshot = this.rebuild();
    for (const listener of this.listeners) listener();
  }

  private rebuild(): NdmspcPadSnapshot {
    return Object.freeze({
      layout: this.layout,
      ...(this.active === undefined ? {} : { active: this.active }),
      error: this.error,
    });
  }
}

/**
 * Pads in grid order — the numbered ones by number (`pad2` before `pad10`), any other ids after them
 * in the order they arrived — so the layout's array reads like the grid however payloads arrive.
 */
function orderPads(pads: NdmspcPad[]): NdmspcPad[] {
  return [...pads].sort((left, right) => rank(left.id) - rank(right.id));
}

function rank(id: string): number {
  return padNumberOf(id) ?? Number.MAX_SAFE_INTEGER;
}

/** A pad's tabs with the object placed: the tab replaced, or a new one added. */
function withTab(
  tabs: NdmspcPadTab[],
  tabId: string,
  tabLabel: string,
  object: NdmspcRenderable,
  mode: "replace" | "append",
): NdmspcPadTab[] {
  if (mode === "replace") {
    const index = tabs.findIndex((tab) => tab.id === tabId);
    if (index === -1) return [...tabs, { id: tabId, label: tabLabel, objects: [object] }];
    const next = [...tabs];
    next[index] = { ...tabs[index], label: tabLabel, objects: [object] };
    return next;
  }

  // Appending keeps what came before, so the tab's id has to be free (a second drill-down of the
  // same name would otherwise overwrite the first).
  const id = uniqueId(
    tabs.map((tab) => tab.id),
    tabId,
  );
  return [...tabs, { id, label: tabLabel, objects: [object] }];
}

function uniqueId(taken: string[], wanted: string): string {
  const base = wanted === "" ? "tab" : wanted;
  if (!taken.includes(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.includes(candidate)) return candidate;
  }
}

/**
 * The objects a payload asks to show, and where each belongs.
 *
 * The only display path is the envelope a tool writes under `payload.pad` — one, or a list of them —
 * so a tool the viewport has never heard of needs no change here. Anything else in the payload is a
 * tool's own business and is ignored.
 */
function placementsOf(
  payload: Record<string, unknown>,
  defaultPad: string,
  defaultTab: string,
): Placement[] {
  const envelope = payload["pad"];
  if (envelope === undefined) return [];

  const envelopes = (Array.isArray(envelope) ? envelope : [envelope]).filter(isRecord);
  return envelopes.map((one) => envelopePlacement(one, defaultPad, defaultTab));
}

/** One generic envelope: the object it carries, and where the server wants it shown. */
function envelopePlacement(
  envelope: Record<string, unknown>,
  defaultPad: string,
  defaultTab: string,
): Placement {
  const targetPad = stringOf(envelope["pad"]);
  const label =
    stringOf(envelope["tab"]) ||
    stringOf(envelope["label"]) ||
    stringOf(envelope["kind"]) ||
    defaultTab;
  return {
    padId: targetPad || defaultPad,
    tabId: slug(label),
    tabLabel: label,
    mode: envelope["append"] === true ? "append" : "replace",
    replace: envelope["replace"] === true,
    object: {
      kind: stringOf(envelope["kind"]) || "json",
      value: envelope["value"],
      ...(targetPad.trim() === "" ? { targetPad } : {}),
      options: isRecord(envelope["options"]) ? envelope["options"] : undefined,
      handlers: handlersOf(envelope["handlers"]),
      label: stringOf(envelope["label"]),
    },
  };
}

/** The click/hover handlers a payload carries, when it carries any. */
function handlersOf(value: unknown): NdmspcRenderHandlers | undefined {
  if (!isRecord(value)) return undefined;
  const handlers: NdmspcRenderHandlers = {};
  const click = actionsOf(value["click"]);
  const dblclick = actionsOf(value["dblclick"]);
  const hover = actionsOf(value["hover"]);
  if (click !== undefined) handlers.click = click;
  if (dblclick !== undefined) handlers.dblclick = dblclick;
  if (hover !== undefined) handlers.hover = hover;
  return Object.keys(handlers).length === 0 ? undefined : handlers;
}

/** The actions of one handler: the ones this library carries out (`http`), others dropped. */
function actionsOf(value: unknown): NdmspcRenderAction | NdmspcRenderAction[] | undefined {
  if (Array.isArray(value)) {
    const actions = value.filter(isAction);
    return actions.length === 0 ? undefined : actions;
  }
  return isAction(value) ? value : undefined;
}

function isAction(value: unknown): value is NdmspcRenderAction {
  return (
    isRecord(value) && typeof value["method"] === "string" && typeof value["path"] === "string"
  );
}

/** A tab id from a label: lowercase, alphanumerics and dashes. */
function slug(label: string): string {
  const text = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return text === "" ? "tab" : text;
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
