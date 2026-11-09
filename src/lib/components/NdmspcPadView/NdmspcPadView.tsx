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
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  configSubjectGet,
  histogramExportPadLabel,
  histogramSubjectGet,
  listConfiguredHistogramPads,
  listHistogramExportPads,
} from "@ndmspc/ndmvr";
import { parse } from "jsroot";

import { sceneExportName, sceneExportObject } from "../../viewport/sceneObject";

import { Box, ChevronDown, Download, FileJson, SlidersHorizontal } from "lucide-react";

import {
  getCombinationState,
  padLayoutOf,
  setPadLayout,
  subscribeCombinationState,
} from "../../explorer/state";
import type { NdmspcRoomSession } from "../../room";
import { cn } from "../../utils";
import { env } from "../../utils/runtimeEnv";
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
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../ui/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import JsonExportDialog from "./JsonExportDialog";
import StlExportDialog from "./StlExportDialog";

/** The renderers the 3D scene can draw a histogram with: the native one, or jsroot's view. */
type SceneRenderer = "ndmvr" | "jsroot";

/**
 * The renderer a 3D view starts with, from `VITE_NDMSPC_3D_RENDERER`.
 *
 * Read through the runtime env so a deployment can set it on the server without rebuilding the
 * page. Anything other than `ndmvr` starts on jsroot - the JSON/ROOT view - which is the default
 * for now; set `VITE_NDMSPC_3D_RENDERER=ndmvr` to make the native renderer the default again.
 */
const DEFAULT_SCENE_RENDERER: SceneRenderer =
  (env("VITE_NDMSPC_3D_RENDERER") ?? "").toLowerCase() === "ndmvr" ? "ndmvr" : "jsroot";

/** How many actions the log keeps. */
const ACTION_LOG_LIMIT = 20;

function sceneHistogram(object: NdmspcRenderable | undefined) {
  if (!object) return;
  try {
    const parsed = parse(
      typeof object.value === "string" ? object.value : JSON.stringify(object.value),
    );
    return parsed?._typename === "TList" ? parsed.arr?.[0] : parsed;
  } catch {
    return;
  }
}

/** The jsroot object a pad shows, from the layout the view holds. */
function padRenderable(layout: NdmspcPadLayout, padId: string): NdmspcRenderable | undefined {
  const pad = layout.pads.find((one) => one.id === padId);
  const tab = pad?.tabs.find((one) => one.id === pad?.activeTabId) ?? pad?.tabs[0];
  return tab?.objects.find((one) => one.kind === "jsroot");
}

/** The ROOT class of the histogram a pad shows (`TH2F`, …), or `""` when it holds none. */
function padHistogramType(layout: NdmspcPadLayout, padId: string): string {
  const root = sceneHistogram(padRenderable(layout, padId));
  const typename = root?._typename;
  return typeof typename === "string" ? typename : "";
}

/**
 * The 2D/3D switch.
 *
 * Both modes are named, so it reads as a choice rather than a one-way button. It is the same
 * segmented control the rooms view uses for its scope: one bordered group, the active segment filled
 * with the primary colour, the inactive one muted. That keeps the toolbar's smallest control
 * recognisable across the app.
 */
function ViewModeToggle({
  show3D,
  onChange,
}: {
  show3D: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div
      className="inline-flex items-center rounded-md border border-border bg-background p-0.5"
      role="group"
      aria-label="Pad view"
    >
      <button
        type="button"
        aria-pressed={!show3D}
        title="Show the 2D pads"
        onClick={() => onChange(false)}
        className={cn(
          "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
          show3D
            ? "text-muted-foreground hover:text-foreground"
            : "bg-primary text-primary-foreground",
        )}
      >
        2D
      </button>
      <button
        type="button"
        aria-pressed={show3D}
        title="Show the 3D scene"
        onClick={() => onChange(true)}
        className={cn(
          "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
          show3D
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        3D
      </button>
    </div>
  );
}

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
  /**
   * The 3D scene's pad this view publishes to and exports. The histogram shown in 3D and the one
   * written to STL are always the same pad.
   */
  scenePadId?: string;
  /**
   * The tool group whose pads are shown. Each group keeps its own drawings, so a group switch clears
   * the view and restores that group's objects rather than adding to the one before (see
   * `useNdmspcViewport`).
   */
  group?: string;
  /**
   * The session (open file) whose pads are shown. A room can hold several sessions of one group, and
   * each keeps its own drawings, so a session switch clears the view and restores that session's
   * objects rather than adding to the one before. Falls back to the group when the caller names none.
   */
  sessionId?: string;
  /**
   * Whether the pads are stacked, one to a row. A narrow screen says so: the session's own shape still
   * decides how many pads there are (its rows × columns), and they are shown as that many rows of one.
   */
  vertical?: boolean;
  /**
   * What the pads' toolbar leads with — a pane's own name and its focus button, say. On a narrow screen
   * the toolbar is folded away, and this is shown in the row above the pads instead.
   */
  leading?: ReactNode;
  /** What the toolbar ends with, beside Clear all — a pane's focus button, say. */
  trailing?: ReactNode;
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
  /**
   * Called when the view's own **Clear all** empties the pads, beside clearing them here.
   *
   * The room keeps what each session has drawn, so a view that joins later (or this one coming back) is
   * shown the drawings again: a caller in a room passes a handler that forgets them there too, or clearing
   * would look like it had done nothing.
   */
  onClearAll?: () => void;
  className?: string;
}

export default function NdmspcPadView({
  layout,
  objects,
  session,
  scenePadId = "pad1",
  group,
  sessionId,
  vertical = false,
  leading,
  trailing,
  onAction,
  showActions = false,
  storageKey,
  empty,
  onClearAll,
  className,
}: NdmspcPadViewProps) {
  // The grid belongs to the room's working state when this view is in a room (so the **Save state** button
  // carries it and a reload brings it back), and to a plain browser key when it is not (a demo pane with no
  // session to key it by). One source or the other, never both: the room's state wins while it is bound.
  const combination = useSyncExternalStore(
    subscribeCombinationState,
    getCombinationState,
    getCombinationState,
  );
  const bound = combination.room !== "";
  const scope = { group: group ?? "", session: sessionId ?? "" };
  const storedGrid = (): NdmspcPadLayoutPatch =>
    bound ? padLayoutOf(scope) : rememberedGrid(storageKey);
  const keepGrid = (next: NdmspcPadLayout): void => {
    if (bound) setPadLayout(scope, gridPatchOf(next));
    else rememberGrid(storageKey, next);
  };

  // Seeded once: a caller passing an inline `layout` or `objects` must not rebuild the source (and
  // lose the pads) on every render. A remembered grid — what the viewer last shaped — comes last,
  // since it is the more recent word on the subject.
  const [seed] = useState<NdmspcPadLayout>(() => ({
    ...(layout ?? padOf(objects)),
    ...storedGrid(),
  }));
  /** Whether there is anything to put back, i.e. whether this view was given pads to start from. */
  const hasDefaults = layout !== undefined || (objects !== undefined && objects.length > 0);

  /** The caller's own grid shape — what a group with nothing remembered starts from. */
  const [baseGrid] = useState<NdmspcPadLayoutPatch>(() => gridPatchOf(layout));

  /** Where an action is carried out: the caller's own reporter, or the session's request. */
  const target = useMemo<NdmspcActionReporter | undefined>(
    () => onAction ?? (session === undefined ? undefined : sessionDispatcher(session)),
    [onAction, session],
  );

  // Every reported action is kept (cheap and capped) and drawn only with `showActions`, so turning
  // the log on or off never rebuilds the source.
  const [actions, setActions] = useState<string[]>([]);
  /** Whether the grid's own toolbar is folded out; folded away it is, on a narrow screen. */
  const [showTools, setShowTools] = useState(false);
  const [show3D, setShow3D] = useState(false);
  // jsroot is the current deployment default (`VITE_NDMSPC_3D_RENDERER`), and NDMVR is the native
  // alternative: only it produces the printable geometry the STL export needs.
  const [renderer, setRenderer] = useState<SceneRenderer>(DEFAULT_SCENE_RENDERER);
  const [stlOpen, setStlOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  // What the STL dialog offers: the pads that hold a histogram right now, read when it is opened so a
  // pad drawn since the last visit is there. The histogram class is carried too — the dialog shows it
  // in the pad label and offers the shape options that class has.
  const [stlPads, setStlPads] = useState<{ id: string; label: string; type: string }[]>([]);
  // What the JSON dialog offers: the same pads, each with the object the 3D scene was given, serialized
  // — the nested payload when the server sent one.
  const [jsonPads, setJsonPads] = useState<
    { id: string; label: string; json?: string; jsonName?: string }[]
  >([]);
  const [sceneTarget, setSceneTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("ndmspc:scene-target", { detail: show3D ? sceneTarget : null }),
    );
    return () => {
      window.dispatchEvent(new CustomEvent("ndmspc:scene-target", { detail: null }));
    };
    // Re-create the 3D scene when the renderer changes: the host keeps the previous renderer's
    // objects in the scene, so switching from JSROOT to NDMVR left both drawn at once.
  }, [show3D, sceneTarget, renderer]);
  // The host can hand the pad back while the 3D viewer is still loading (its wait dialog offers
  // Close): leaving 3D here dispatches the null target above, so the host stops waiting for a surface
  // this pad no longer shows.
  useEffect(() => {
    const leave3D = () => setShow3D(false);
    window.addEventListener("ndmspc:scene-cancel", leave3D);
    return () => window.removeEventListener("ndmspc:scene-cancel", leave3D);
  }, []);
  const dispatch = useMemo<NdmspcActionReporter>(
    () => (action, args) => {
      setActions((current) => [...current, actionLine(action, args)].slice(-ACTION_LOG_LIMIT));
      target?.(action, args);
    },
    [target],
  );

  const viewport = useNdmspcViewport(session, {
    layout: seed,
    dispatch,
    ...(group === undefined ? {} : { group }),
    ...(sessionId === undefined ? {} : { sessionId }),
  });

  // Only the scene's own pad feeds the 3D scene: it mounts one wrapper, and the STL export names the
  // same pad. Sending every pad put each of their histograms in the scene at once.
  useEffect(() => {
    if (!session) return;
    const pad = viewport.layout.pads.find((one) => one.id === scenePadId);
    if (pad === undefined) return;
    // A pad the configuration does not know about has no wrapper to receive it, so ask for one first.
    if (!listConfiguredHistogramPads().includes(pad.id)) {
      const grid = configSubjectGet().getHistogramGridConfig();
      configSubjectGet().appendPads([pad.id], "simple", {
        scale: grid?.scale ?? { x: 20, y: 10, z: 10 },
        padding: grid?.padding ?? { x: 0, y: 0, z: 0 },
        origin: grid?.origin ?? { x: -10, y: 0, z: -5 },
      });
    }
    const tab = pad.tabs.find((one) => one.id === pad.activeTabId) ?? pad.tabs[0];
    const object = tab?.objects.find((one) => one.kind === "jsroot");
    const root = sceneHistogram(object);
    const supported = root?.nested || /^TH[123]\w*$|^TProfile\w*$/.test(root?._typename ?? "");
    // A pad with nothing drawable is left alone: jsroot cannot build a 3D object from nothing, so the
    // scene would only report a failure. The pad keeps what it showed until it is drawn into again.
    if (!supported) return;
    void histogramSubjectGet()
      .next({
        id: pad.id,
        // ndmvr takes the nested payload when it has one; jsroot always reads the full ROOT object.
        obj: renderer === "ndmvr" ? (root.nested ?? root) : root,
        opts: { render: renderer },
      })
      .catch(console.error);
  }, [session, viewport.layout, renderer, scenePadId]);

  // The grid is remembered per key, and a caller passes the group's own key, so switching groups brings
  // back that group's own arrangement — its rows, columns, page and pad in hand. It is **replaced**, not
  // merged: the keys the group did not store fall back to the caller's shape (the default when there is
  // none), so a group never keeps the shape, or the pad in hand, the group before it was left with.
  // Only the arrangement is touched; the pads themselves are the viewport's (restored per group).
  const source = viewport.source;
  useEffect(() => {
    // The grid for this scope: the room's working state when it is bound, else the browser key. Read
    // inline so the dependencies below are exactly what this effect reads.
    const grid = bound
      ? padLayoutOf({ group: group ?? "", session: sessionId ?? "" })
      : rememberedGrid(storageKey);
    source.setLayout({ pads: source.getState().layout.pads, ...baseGrid, ...grid });
    // Re-applied when the scope changes (a different group/session) or the room's state binds, so a
    // restored grid lands even though the source was first built before the room's state was loaded.
  }, [source, storageKey, baseGrid, bound, group, sessionId]);

  /** Merge a grid change in, and remember it for next time. */
  const change = (patch: NdmspcPadLayoutPatch) => {
    const next = { ...viewport.layout, ...patch };
    viewport.source.setLayout(next);
    keepGrid(next);
  };

  // The pads it started from are the component's own business, so a viewer can always put them back:
  // clearing a pad (or all of them) is otherwise a one-way door. A caller that gave no pads (a room
  // following a stream) gets no such button.
  const loadDefaults = () => {
    viewport.source.setLayout(seed);
    keepGrid(seed);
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

  // One pad to a page, so the pages are the pads the session holds: the pager is what walks them. On a
  // narrow screen the grid's own toolbar is folded away behind the toggle - the shape is 1x1 and not the
  // user's to set there - and comes back when it is wanted.
  //
  // The shape is derived here, on every render, rather than written into the layout: a step that draws into
  // a second or third pad must get a page for it as it arrives, and the session's own (wide-screen) grid
  // must be left as it was for when the phone is put down.
  const drawnPads = viewport.layout.pads.reduce((most, pad) => {
    const number = Number(String(pad.id).replace(/[^0-9]/g, ""));
    return Number.isFinite(number) && number > most ? number : most;
  }, 0);
  const shownLayout = vertical
    ? {
        ...viewport.layout,
        rows: 1,
        columns: 1,
        auto: false,
        maxPads: Math.max(drawnPads, viewport.layout.maxPads ?? 0, 1),
      }
    : viewport.layout;
  const page = shownLayout.page ?? 0;
  const pages = Math.max(shownLayout.maxPads ?? 1, 1);
  /** Opens the STL dialog with the pads that hold a histogram right now. */
  const openStlExport = () => {
    setStlPads(
      listHistogramExportPads().map((id) => ({
        id,
        label: histogramExportPadLabel(id),
        type: padHistogramType(viewport.layout, id),
      })),
    );
    setStlOpen(true);
  };
  /** Opens the JSON dialog with the pads the scene holds, each with the object it was given. */
  const openJsonExport = () => {
    setJsonPads(
      listHistogramExportPads().map((id) => {
        const entry = { id, label: histogramExportPadLabel(id) };
        const object = sceneExportObject(padRenderable(viewport.layout, id)?.value);
        if (object === undefined || object === null) return entry;
        try {
          return {
            ...entry,
            json: JSON.stringify(object),
            jsonName: `${sceneExportName(object, id)}.json`,
          };
        } catch {
          // A value that cannot be written is left out: the dialog says so for that pad.
          return entry;
        }
      }),
    );
    setJsonOpen(true);
  };
  const heading = (
    <>
      {leading}
      {session && <ViewModeToggle show3D={show3D} onChange={setShow3D} />}
    </>
  );

  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col", className)}
      onKeyDown={(event) => event.stopPropagation()}
      onKeyUp={(event) => event.stopPropagation()}
    >
      {show3D && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1">
          <ViewModeToggle show3D={show3D} onChange={setShow3D} />
          <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
            Renderer
          </span>
          <Select
            value={renderer}
            items={{ ndmvr: "NDMVR", jsroot: "JSROOT" }}
            onValueChange={(value) => {
              if (value === "ndmvr" || value === "jsroot") setRenderer(value);
            }}
          >
            <SelectTrigger
              className="h-6 w-24 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
              aria-label="3D renderer"
              title="Draw the 3D scene with NDMVR (the native renderer) or JSROOT (the ROOT/JSON view)"
            >
              <SelectValue>{renderer === "ndmvr" ? "NDMVR" : "JSROOT"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ndmvr" label="NDMVR" className="text-[10px]">
                NDMVR
              </SelectItem>
              <SelectItem value="jsroot" label="JSROOT" className="text-[10px]">
                JSROOT
              </SelectItem>
            </SelectContent>
          </Select>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={renderer !== "ndmvr"}
                  title={
                    renderer === "ndmvr"
                      ? "Export the 3D view"
                      : "STL export needs the NDMVR renderer"
                  }
                />
              }
            >
              <Download className="h-3.5 w-3.5" />
              Export
              <ChevronDown className="h-3 w-3" />
            </MenuTrigger>
            <MenuContent>
              <MenuItem onClick={openStlExport}>
                <Box className="h-3.5 w-3.5 shrink-0" />
                STL (3D printing)
              </MenuItem>
              <MenuItem onClick={openJsonExport}>
                <FileJson className="h-3.5 w-3.5 shrink-0" />
                JSON (nested object)
              </MenuItem>
            </MenuContent>
          </Menu>
          <span className="ml-auto">{trailing}</span>
        </div>
      )}
      <div ref={setSceneTarget} className="relative min-h-0 flex-1">
        <div
          className={cn("absolute inset-0 flex min-h-0 flex-col", show3D && "invisible")}
          inert={show3D}
        >
          {vertical ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-border px-2 py-1 text-[10px] text-muted-foreground uppercase">
              {showTools ? null : (
                <>
                  {heading}
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => change({ page: Math.max(page - 1, 0) })}
                    disabled={page <= 0}
                  >
                    Prev
                  </Button>
                  <span>
                    Page {page + 1} / {pages}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => change({ page: Math.min(page + 1, pages - 1) })}
                    disabled={page >= pages - 1}
                  >
                    Next
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                onClick={() => setShowTools((on) => !on)}
                title={showTools ? "Hide the grid controls" : "Show the grid controls"}
                aria-label={showTools ? "Hide the grid controls" : "Show the grid controls"}
                aria-pressed={showTools}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </Button>
              {trailing}
            </div>
          ) : null}
          <NdmspcViewport
            layout={shownLayout}
            vertical={vertical}
            onAction={viewport.onAction}
            // Folded away on a narrow screen until the toggle asks for it - and then the leading is shown in
            // the row above instead, so the pane's name and its focus button never go with it.
            {...(vertical && !showTools
              ? {}
              : { onLayoutChange: change, leading: heading, trailing })}
            onActiveTabChange={(padId, tabId) => viewport.source.setActiveTab(padId, tabId)}
            onCloseTab={(padId, tabId) => viewport.source.closeTab(padId, tabId)}
            onClear={(padId) => viewport.source.clear(padId)}
            onToggleAddTabs={(padId, addTabs) => viewport.source.setPadAddTabs(padId, addTabs)}
            onClearAll={() => {
              viewport.source.clear();
              // The room forgets them too, so a view that joins afterwards starts empty rather than being
              // handed back what this one cleared.
              onClearAll?.();
            }}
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
      </div>
      <StlExportDialog open={stlOpen} onOpenChange={setStlOpen} pads={stlPads} padId={scenePadId} />
      <JsonExportDialog
        open={jsonOpen}
        onOpenChange={setJsonOpen}
        pads={jsonPads}
        padId={scenePadId}
      />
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
 * The grid fields of a caller's layout, and nothing else — the shape a group with nothing remembered
 * falls back to. Only the arrangement is taken; the pads are the viewport's own.
 */
function gridPatchOf(layout: NdmspcPadLayout | undefined): NdmspcPadLayoutPatch {
  const patch: NdmspcPadLayoutPatch = {};
  if (layout === undefined) return patch;
  if (layout.rows !== undefined) patch.rows = layout.rows;
  if (layout.columns !== undefined) patch.columns = layout.columns;
  if (layout.auto !== undefined) patch.auto = layout.auto;
  if (layout.maxPads !== undefined) patch.maxPads = layout.maxPads;
  if (layout.page !== undefined) patch.page = layout.page;
  if (layout.targetPad !== undefined) patch.targetPad = layout.targetPad;
  if (layout.mode !== undefined) patch.mode = layout.mode;
  if (layout.rotatePads !== undefined) patch.rotatePads = layout.rotatePads;
  return patch;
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
