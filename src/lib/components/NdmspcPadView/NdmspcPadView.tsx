/**
 * NDMSPC UI — `NdmspcPadView`.
 *
 * The pads, wired and managed: it owns a `NdmspcPadSource` (through `useNdmspcViewport`), so the
 * toolbar, the grid, the pad picker and the Clear buttons all belong to one component. Hand it the
 * pads to start from — a `layout`, or plain `objects` for the first pad — and optionally a room
 * `session` to follow, in which case payloads fill the pads and a click goes back over that session.
 *
 * `NdmspcViewport` is the presentational grid this is built on; a caller that wants the source
 * itself (`show`, `setLayout`, its own dispatch) uses `useNdmspcViewport` directly.
 */
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import type { NdmspcRoomSession } from "../../room";
import { cn } from "../../utils";
import { sessionDispatcher, useNdmspcViewport } from "../../viewport";
import type {
  NdmspcActionReporter,
  NdmspcPadLayout,
  NdmspcRenderAction,
  NdmspcRenderable,
} from "../../viewport";
import NdmspcViewport from "../NdmspcViewport";
import type { NdmspcPadLayoutPatch } from "../NdmspcViewport";
import { Button } from "../ui/button";

/** How many actions the log keeps. */
const ACTION_LOG_LIMIT = 20;

export interface NdmspcPadViewProps {
  /**
   * The pads to start from. Taken once — later changes are ignored, since the pads (and everything a
   * room has drawn into them) belong to this component once it is mounted.
   */
  layout?: NdmspcPadLayout;
  /** Objects for the first pad, when no `layout` is given (a set of samples, say). Taken once too. */
  objects?: NdmspcRenderable[];
  /** Follow this room's stream; without it the view is a plain display. */
  session?: NdmspcRoomSession;
  /** Where an object's action goes when there is no session to carry it out. */
  onAction?: NdmspcActionReporter;
  /** Draw the actions reported so far under the pads — where a click went. */
  showActions?: boolean;
  /**
   * A `localStorage` key to remember the grid under — its shape, its page, the pad in hand and the
   * mode. Only the grid is remembered, never the pads: those are data, and they come from the stream
   * (or from `layout`/`objects`) again. One key per room keeps each room's arrangement its own.
   */
  storageKey?: string;
  /** What to say when there is nothing to show; a plain line by default. */
  empty?: ReactNode;
  className?: string;
}

export default function NdmspcPadView({
  layout,
  objects,
  session,
  onAction,
  showActions = false,
  storageKey,
  empty,
  className,
}: NdmspcPadViewProps) {
  // Seeded once: a caller passing an inline `layout` or `objects` must not rebuild the source (and
  // lose the pads) on every render. A remembered grid — what the viewer last shaped — comes last,
  // since it is the more recent word on the subject.
  const [seed] = useState<NdmspcPadLayout>(() => ({
    ...(layout ?? padOf(objects)),
    ...rememberedGrid(storageKey),
  }));
  /** Whether there is anything to put back, i.e. whether this view was given pads to start from. */
  const hasDefaults = layout !== undefined || (objects !== undefined && objects.length > 0);

  /** Where an action is carried out: the caller's own reporter, or the session's request. */
  const target = useMemo<NdmspcActionReporter | undefined>(
    () => onAction ?? (session === undefined ? undefined : sessionDispatcher(session)),
    [onAction, session],
  );

  // Every reported action is kept (cheap and capped) and drawn only with `showActions`, so turning
  // the log on or off never rebuilds the source.
  const [actions, setActions] = useState<string[]>([]);
  const dispatch = useMemo<NdmspcActionReporter>(
    () => (action, args) => {
      setActions((current) => [...current, actionLine(action, args)].slice(-ACTION_LOG_LIMIT));
      target?.(action, args);
    },
    [target],
  );

  const viewport = useNdmspcViewport(session, { layout: seed, dispatch });

  /** Merge a grid change in, and remember it for next time. */
  const change = (patch: NdmspcPadLayoutPatch) => {
    const next = { ...viewport.layout, ...patch };
    viewport.source.setLayout(next);
    rememberGrid(storageKey, next);
  };

  // The pads it started from are the component's own business, so a viewer can always put them back:
  // clearing a pad (or all of them) is otherwise a one-way door. A caller that gave no pads (a room
  // following a stream) gets no such button.
  const loadDefaults = () => {
    viewport.source.setLayout(seed);
    rememberGrid(storageKey, seed);
  };
  // Outlined, not a muted ghost: on the empty state this is the only control on screen, and a
  // borderless grey word there does not read as one.
  const defaults = (
    <Button
      type="button"
      variant="outline"
      size="xs"
      title="Put back the pads this view started from"
      onClick={loadDefaults}
    >
      Load defaults
    </Button>
  );

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <NdmspcViewport
        layout={viewport.layout}
        onAction={viewport.onAction}
        onLayoutChange={change}
        onActiveTabChange={(padId, tabId) => viewport.source.setActiveTab(padId, tabId)}
        onCloseTab={(padId, tabId) => viewport.source.closeTab(padId, tabId)}
        onClear={(padId) => viewport.source.clear(padId)}
        onClearAll={() => viewport.source.clear()}
        actions={hasDefaults ? defaults : undefined}
        // With every pad gone there is no toolbar to hold the button, so the empty state carries it.
        empty={
          hasDefaults ? (
            <div className="flex flex-col items-center gap-2">
              {empty ?? "Nothing to show yet."}
              {defaults}
            </div>
          ) : (
            empty
          )
        }
      />

      {showActions && actions.length > 0 ? (
        <div className="max-h-24 shrink-0 overflow-auto border-t border-border px-3 py-1.5 font-mono text-[10px] text-muted-foreground">
          {actions.map((line, index) => (
            // An append-only log, so the index is the line's identity.
            <div key={index} className="truncate">
              {line}
            </div>
          ))}
        </div>
      ) : null}

      {target === undefined ? (
        <p className="shrink-0 border-t border-border px-3 py-1 text-[10px] text-muted-foreground">
          Nothing here carries an action out: give the view a session or an `onAction`.
        </p>
      ) : null}
    </div>
  );
}

/** The layout of a single pad holding those objects in one tab. */
function padOf(objects: NdmspcRenderable[] | undefined): NdmspcPadLayout {
  if (objects === undefined || objects.length === 0) return { pads: [] };
  return { pads: [{ id: "pad1", tabs: [{ id: "objects", label: "objects", objects }] }] };
}

/** One line of the log: what a click meant, and where it happened. */
function actionLine(action: NdmspcRenderAction, args?: Record<string, unknown>): string {
  const where =
    args === undefined
      ? ""
      : Object.entries(args)
          // `obj` is the whole object the click came from — too much for one log line.
          .filter(([key, value]) => key !== "obj" && value !== undefined)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(" ");
  return `${action.method} ${action.path}${where === "" ? "" : `  (${where})`}`;
}

/**
 * The grid a viewer last left under that key. Only the arrangement is remembered — its shape, its
 * page, the pad in hand, the mode — never the pads, which are data and come back from the stream (or
 * from `layout`/`objects`) anyway. Nothing is read without a key, and a stored entry that is not the
 * shape it should be (an old version, a hand edit) is ignored field by field.
 */
function rememberedGrid(key: string | undefined): NdmspcPadLayoutPatch {
  if (key === undefined) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return {};
    const stored = JSON.parse(raw) as Record<string, unknown>;
    const patch: NdmspcPadLayoutPatch = {};
    if (typeof stored["rows"] === "number") patch.rows = stored["rows"];
    if (typeof stored["columns"] === "number") patch.columns = stored["columns"];
    if (typeof stored["auto"] === "boolean") patch.auto = stored["auto"];
    if (typeof stored["maxPads"] === "number") patch.maxPads = stored["maxPads"];
    if (typeof stored["page"] === "number") patch.page = stored["page"];
    if (typeof stored["targetPad"] === "string") patch.targetPad = stored["targetPad"];
    if (stored["mode"] === "fixed" || stored["mode"] === "rotate") patch.mode = stored["mode"];
    const rotatePads = stored["rotatePads"];
    if (Array.isArray(rotatePads) && rotatePads.every((one) => typeof one === "string")) {
      patch.rotatePads = rotatePads as string[];
    }
    return patch;
  } catch {
    // No storage (a private window), or something else entirely under that key.
    return {};
  }
}

/** Remember the grid's arrangement under that key; nothing is stored without one. */
function rememberGrid(key: string | undefined, layout: NdmspcPadLayout): void {
  if (key === undefined) return;
  try {
    const stored: Record<string, unknown> = {};
    if (layout.rows !== undefined) stored["rows"] = layout.rows;
    if (layout.columns !== undefined) stored["columns"] = layout.columns;
    if (layout.auto !== undefined) stored["auto"] = layout.auto;
    if (layout.maxPads !== undefined) stored["maxPads"] = layout.maxPads;
    if (layout.page !== undefined) stored["page"] = layout.page;
    if (layout.targetPad !== undefined) stored["targetPad"] = layout.targetPad;
    if (layout.mode !== undefined) stored["mode"] = layout.mode;
    if (layout.rotatePads !== undefined) stored["rotatePads"] = layout.rotatePads;
    window.localStorage.setItem(key, JSON.stringify(stored));
  } catch {
    // Storage unavailable: the grid simply is not remembered.
  }
}
