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
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  configSubjectGet,
  histogramExportPadLabel,
  histogramSubjectGet,
  listConfiguredHistogramPads,
  listHistogramExportPads,
  stateSubjectGet,
} from "@ndmspc/ndmvr";
import { parse } from "jsroot";

import {
  sceneExportName,
  sceneExportObject,
  sceneDrawing,
  sceneIsNested,
  sceneTree,
  sceneTreeLevels,
} from "../../viewport/sceneObject";

import { Box, ChevronDown, Download, Eraser, FileJson, SlidersHorizontal } from "lucide-react";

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

/**
 * How the **deepest** level's values grow its cells.
 *
 * `cubic` is jsroot's TH3 box — the cube root of the value's position in the slice's own range, which is what the
 * 2D pad draws, so a scene on it shows the same cubes as the pad beside it. `linear` is ndmvr's own scaling, a
 * straight ramp between the layer's factor bounds. What the frames above the deepest show is the separate
 * {@link FrameScale}. The scene reads both from its own config (`histogram.scale.size` / `.layer`), so a switch
 * takes effect on the drawing that is already there.
 */
type SizeGrowth = "cubic" | "linear";

/**
 * What the frames **above** the deepest show — the levels a nested map drills through.
 *
 * `structure` (the default) draws every one of their cells at full size: those frames hold averages of the deepest
 * values (a mean of means), so scaled by their own range they read as noise, while the slices they stand for are
 * what the nested picture is there to show. `values` is the older reading — each frame ramps its own cells by its
 * own range — so a slice holding more shows bigger cells, at the cost of the averages sitting on the same footing
 * as the data they average.
 */
type FrameScale = "structure" | "values";

/**
 * The scene starts on the cubic curve — the cube root of the value's place in the slice's own range — because that
 * is what the 2D pad draws, so the two views agree without anyone touching the switch. The linear ramp over the
 * layer's exported range is the alternative.
 */
const DEFAULT_SIZE_GROWTH: SizeGrowth = "cubic";

/** The frames above the deepest start as structure, which is what makes a nested map readable. */
const DEFAULT_FRAME_SCALE: FrameScale = "structure";

/**
 * How an **id** projection's cells are sized.
 *
 * `normal` scales them by the bin's value, the scene's usual reading. `same` draws every populated bin at one
 * size: an entry id is a label, not a magnitude, and scaling by it makes every populated bin a near full-size
 * box, so the map's levels run into one another. The id projection starts on `normal`.
 */
type IdCellScale = "normal" | "same";
const DEFAULT_ID_CELL_SCALE: IdCellScale = "normal";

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
 * What a pad's tabs carry for the 3D scene — the nested export and what its cells hold.
 *
 * The server attaches all of it to the map's **first** layer, so it is taken wherever that object sits among the
 * pad's tabs: the active tab is the 2D view's business, and switching it must not swap the tree for one of its
 * layers. A pad whose tabs carry no tree (a tool drawing plain histograms) gives nothing.
 */
/**
 * The export each pad was last sent, by pad id.
 *
 * The tree is a big object, so an envelope carries it only when a reshape changed it; a redraw of the same tree
 * (a form field, a drill) names the tree in `generation` alone, and the viewer goes on with this copy.
 */
const keptTrees = new Map<string, { generation?: number; nested: unknown }>();

function padSceneTree(layout: NdmspcPadLayout, padId: string): ReturnType<typeof sceneTree> {
  const pad = layout.pads.find((one) => one.id === padId);
  // Newest first: a pad merges tabs by label and keeps every tab a later payload did not mention (an older
  // reshape's, a previous drill's), and tabs are appended in drawing order.
  const drawings = [...(pad?.tabs ?? [])]
    .reverse()
    .flatMap((tab) => tab.objects)
    .filter((object) => object.kind === "jsroot")
    .map((object) => sceneDrawing(object.value))
    .filter((drawing) => drawing !== undefined);
  // A map's metadata — its reading, its tree and that tree's generation — rides on the drawing's **first** layer,
  // so follow the newest drawing that names one. Its deeper layers name nothing and must not shadow it, or a
  // reshape's new tree would never be seen (the kept export of the previous one would answer instead).
  const named = drawings.find((drawing) => drawing.generation !== undefined);
  if (named !== undefined) {
    if (named.nested !== undefined) {
      keptTrees.set(padId, { generation: named.generation, nested: named.nested });
      return { ...named, nested: named.nested };
    }
    // No export on this payload (it is big: only a drawing that owns the pad sends it): take the one kept for the
    // same tree, and give up when this one names a tree never seen — a viewer cannot invent an export.
    const kept = keptTrees.get(padId);
    if (kept !== undefined && kept.generation === named.generation)
      return { ...named, nested: kept.nested };
    return undefined;
  }
  // Nothing names a tree: a tool of its own sending an export with its object (or a plain histogram).
  const withTree = drawings.find((drawing) => drawing.nested !== undefined);
  return withTree === undefined ? undefined : { ...withTree, nested: withTree.nested };
}

/**
 * Drop pads from the 3D scene.
 *
 * The scene keeps whatever it was last given — a pad with nothing drawable is deliberately left alone
 * (see the send effect), so clearing the pads would otherwise leave their objects on screen. ndmvr has
 * no clear event (`HistogramSubject.next` refuses an empty object); removing the pads from the scene's
 * configuration is what unmounts their `HistogramWrapper`s and disposes their meshes. Only the pads the
 * caller names go — the scene's default grid is not touched — and the next draw re-appends them (see
 * the send effect's `appendPads`).
 *
 * @param ids The pads to remove (the ones this view sent or last showed).
 */
function clearScenePads(ids: string[]) {
  keptTrees.clear();
  if (ids.length === 0) return;
  const configured = listConfiguredHistogramPads();
  const remove = ids.filter((id) => configured.includes(id));
  if (remove.length === 0) return;
  const pads = configSubjectGet().getValue()?.config?.environment?.histogramPads;
  if (!Array.isArray(pads)) return;
  const keep = pads.filter((pad) => !remove.includes((pad as { id?: string }).id ?? ""));
  configSubjectGet().next({ config: { environment: { histogramPads: keep } } });
}

/**
 * Point the scene at the quantity the drawing shows.
 *
 * ndmvr starts on the entry ids (`content`); a mapping drawn for `meanFit` opens on meanFit. Its array selection
 * lives in the pad's own state and it only keeps an array the object offers, so this runs *after* the object was
 * sent — or on its own when the tree is already in the scene and only the reading changed.
 */
function applySelectedArray(
  renderer: SceneRenderer,
  padId: string,
  tree: ReturnType<typeof sceneTree> | undefined,
) {
  if (renderer !== "ndmvr" || tree?.content === undefined) return;
  const state = stateSubjectGet(padId).getValue();
  state.selectedArray = tree.content === "id" ? "content" : tree.content;
  stateSubjectGet(padId).next(state);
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
  // What a reader picked. jsroot is the deployment default (`VITE_NDMSPC_3D_RENDERER`) and NDMVR the native
  // alternative; a nested export is only drawn by NDMVR, so the renderer in use is decided below.
  const [pickedRenderer, setPickedRenderer] = useState<SceneRenderer>(DEFAULT_SCENE_RENDERER);
  const [sizeGrowth, setSizeGrowth] = useState<SizeGrowth>(DEFAULT_SIZE_GROWTH);
  const [frameScale, setFrameScale] = useState<FrameScale>(DEFAULT_FRAME_SCALE);
  const [idCellScale, setIdCellScale] = useState<IdCellScale>(DEFAULT_ID_CELL_SCALE);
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
  // Which tree was last sent to the scene, per pad, and **which renderer received it**: a redraw of the same
  // tree must not rebuild it (the painter starts again at the root and the reader would lose the level they
  // had walked down to), but the same tree drawn by the *other* renderer has not been sent at all — that
  // scene was re-created when the renderer changed, so it holds nothing until the object arrives again.
  //
  // Every send is recorded, _including jsroot's_, which carries no `generation` (a tree is ndmvr's): leaving
  // those out kept a stale ndmvr entry across a switch to jsroot, and switching back matched it and skipped
  // the send — so the scene stayed as jsroot had left it and never returned to the ndmvr view.
  const sentGenerations = useRef(
    new Map<string, { generation?: number; renderer: SceneRenderer }>(),
  );
  const [sceneTarget, setSceneTarget] = useState<HTMLDivElement | null>(null);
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

  // Parsed once per drawing — the export is large, and the pad's own object decides the renderer below.
  const sceneTreeOf = useMemo(
    () => padSceneTree(viewport.layout, scenePadId),
    [viewport.layout, scenePadId],
  );
  // A nested drawing is a tree with children **or** one carrying parameter arrays: JSROOT sees a histogram in
  // both, and only NDMVR shows the hierarchy and the arrays a mapping is read through.
  const nestedScene = useMemo(() => sceneIsNested(sceneTreeOf?.nested), [sceneTreeOf]);
  const renderer: SceneRenderer = pickedRenderer;
  // A nested export starts on NDMVR, a plain histogram on the deployment default — but the reader keeps the last
  // word: the renderer is only re-chosen when the drawing changes *kind* (a tree with children, or a single
  // histogram), not on every redraw of the same kind.
  const lastShape = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (lastShape.current === nestedScene) return;
    lastShape.current = nestedScene;
    setPickedRenderer(nestedScene ? "ndmvr" : DEFAULT_SCENE_RENDERER);
  }, [nestedScene]);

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

  // **How** the scene draws belongs to the scene, not to the histogram: this pushes the switches for the pad and
  // re-renders what is already there. It deliberately does not send the object again — that would rebuild the
  // painter, and with it the drill position (ndmvr makes a fresh pointer at the root), so toggling a switch while
  // looking at a deeper level would throw you back to the first one.
  useEffect(() => {
    if (!session) return;
    const pad = viewport.layout.pads.find((one) => one.id === scenePadId);
    if (pad === undefined) return;
    // The scene draws the tree, not the tab: ndmvr takes the pad's nested export wherever it sits, so switching
    // the 2D tab leaves the 3D view alone.
    const tree = renderer === "ndmvr" ? sceneTreeOf : undefined;
    // One level is a single histogram; more is a nested map, whose nodes each hold their own slice of the data.
    const nested = sceneTreeLevels(tree?.nested) > 1;
    // What those boxes are scaled *by* follows the drawing: a mapping of a parameter's errors scales by the
    // error, one of values — or of entry ids — by the value.
    configSubjectGet().next({
      target: { id: pad.id },
      config: {
        histogram: {
          scale: {
            size: sizeGrowth === "cubic" ? "cubeRoot" : "linear",
            // What the ramp spans. A single histogram takes the node's own cells — jsroot's fit, the range the 2D
            // pad draws — which is ndmvr's `relative`. Everything else takes the **level's** range, the numbers the
            // frame's axis is drawn from (`minMaxValue[layer]` in the painter): a nested tree normalised per node
            // would draw every leaf's largest cell at full size whatever its value, so the frames would not read
            // against one another or their axes.
            parameter: sizeGrowth === "cubic" && !nested ? "relative" : "fixed",
            // The frames above the deepest, as the Frames switch asks: `structure` pins them — `min = max` at the
            // top of the ramp makes the painter's factor exactly 1 for each cell it has a value for (a cell with no
            // value is still left out); `values` clears the pins, so each frame ramps its own cells by its own
            // range. A one-level map has nothing above it either way.
            layer:
              frameScale === "values"
                ? []
                : Array.from({ length: Math.max(0, sceneTreeLevels(tree?.nested) - 1) }, () => ({
                    min: 1,
                    max: 1,
                  })),
            scaleBy: tree?.errors ? "error" : "value",
            // The id projection: an entry id is a label, so the reader may want its cells all alike instead
            // of scaled by the id (see `IdCellScale`); `fixed` is the scene's normal value scaling.
            content:
              sceneTreeOf?.content === "id" && idCellScale === "same" ? "structure" : "fixed",
          },
        },
      },
    });
  }, [session, viewport.layout, renderer, scenePadId, sizeGrowth, frameScale, idCellScale]);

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
    const tree = renderer === "ndmvr" ? sceneTreeOf : undefined;
    const scene = (tree?.nested ?? root) as { _typename?: string } | undefined;
    const supported =
      scene !== undefined &&
      (tree !== undefined || /^TH[123]\w*$|^TProfile\w*$/.test(scene._typename ?? ""));
    // A pad with nothing drawable is left alone: jsroot cannot build a 3D object from nothing, so the
    // scene would only report a failure. The pad keeps what it showed until it is drawn into again.
    if (!supported) return;
    const generation = tree?.generation;
    // Sent already — **to this renderer**, and from the same drawing: another renderer's scene has to be
    // given the object again (see `sentGenerations`), and a jsroot send carries no generation, so only an
    // ndmvr send can answer "the same tree is already in the scene".
    const sent = sentGenerations.current.get(pad.id);
    const sameTree =
      generation !== undefined && sent?.renderer === renderer && sent.generation === generation;
    if (sameTree) {
      // The same tree redrawn — a map form field changed, or a drill — so only its reading moves: the array is
      // re-selected below and the config effect carries the rest. Sending the object would rebuild the painter.
      applySelectedArray(renderer, pad.id, tree);
      return;
    }
    void histogramSubjectGet()
      .next({
        id: pad.id,
        obj: scene,
        opts: { render: renderer, ...(generation === undefined ? {} : { generation }) },
      })
      .then(() => {
        // Recorded for **every** renderer: an ndmvr entry left behind by a switch to jsroot would match
        // itself on the way back and skip the send, so the scene would stay as jsroot left it.
        sentGenerations.current.set(pad.id, {
          ...(generation === undefined ? {} : { generation }),
          renderer,
        });
        // The scene opens on the quantity the drawing is of, not on the entry ids ndmvr starts with: a map drawn
        // for `meanFit` shows meanFit. Its array selection lives in the pad's own state, and it only keeps an
        // array the object offers — hence after the object went in. `id` is what ndmvr calls `content`.
        applySelectedArray(renderer, pad.id, tree);
      })
      .catch(console.error);
    // No switch in the dependencies: a switch only changes *how* the drawing looks, and re-sending the object
    // would rebuild the painter — and the drill position with it.
  }, [session, viewport.layout, renderer, scenePadId]);

  // The room forgot what was drawn (a Clear all, or the light reset): drop those objects from the 3D
  // scene too (see `useNdmspcViewport`, which raises this when an empty pads map arrives). Explicit
  // rather than watching the layout: a run empties the pads for a moment between steps, and rebuilding
  // the scene there left the previous drawing's meshes behind.
  useEffect(() => {
    const clearScene = () => {
      const ids = [...sentGenerations.current.keys()];
      sentGenerations.current.clear();
      clearScenePads(ids);
    };
    window.addEventListener("ndmspc:scene-clear", clearScene);
    return () => window.removeEventListener("ndmspc:scene-clear", clearScene);
  }, []);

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
    // The STL export walks the geometry of one drawn histogram; a nested mapping has no single object to print.
    if (nestedScene) return;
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
        // What the scene was given for this pad: the tree it carries, whichever tab is showing, else the
        // object of the tab itself.
        const object =
          padSceneTree(viewport.layout, id)?.nested ??
          sceneExportObject(padRenderable(viewport.layout, id)?.value);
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
              if (value === "ndmvr" || value === "jsroot") setPickedRenderer(value);
            }}
          >
            <SelectTrigger
              className="h-6 w-24 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
              aria-label="3D renderer"
              title={
                nestedScene
                  ? "A nested mapping — a tree with children — starts on NDMVR; JSROOT shows one level at a time"
                  : "Draw the 3D scene with NDMVR (the native renderer) or JSROOT (the ROOT/JSON view)"
              }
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
          {renderer === "ndmvr" && (
            <>
              <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                Cell growth
              </span>
              <Select
                value={sizeGrowth}
                items={{ cubic: "Cubic", linear: "Linear" }}
                onValueChange={(value) => {
                  if (value === "cubic" || value === "linear") setSizeGrowth(value);
                }}
              >
                <SelectTrigger
                  className="h-6 w-24 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
                  aria-label="Cell growth"
                  title="How the deepest level's values grow its cells: Cubic = jsroot's cube root (a single histogram uses its own values, as the 2D pad fits them), Linear = a straight ramp over the level's range. What the frames above it show is the Frames switch"
                >
                  <SelectValue>{sizeGrowth === "cubic" ? "Cubic" : "Linear"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cubic" label="Cubic" className="text-[10px]">
                    Cubic
                  </SelectItem>
                  <SelectItem value="linear" label="Linear" className="text-[10px]">
                    Linear
                  </SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                Frames
              </span>
              <Select
                value={frameScale}
                items={{ structure: "Structure", values: "Values" }}
                onValueChange={(value) => {
                  if (value === "structure" || value === "values") setFrameScale(value);
                }}
              >
                <SelectTrigger
                  className="h-6 w-24 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
                  aria-label="Frames above the deepest level"
                  title="What the frames above the deepest level show: Structure = every cell at full size, so the slices a nested map drills through stand out (they hold averages of the values, and their own range reads as noise); Values = each frame ramps its own cells by its own range, so a slice holding more shows bigger cells"
                >
                  <SelectValue>{frameScale === "structure" ? "Structure" : "Values"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="structure" label="Structure" className="text-[10px]">
                    Structure
                  </SelectItem>
                  <SelectItem value="values" label="Values" className="text-[10px]">
                    Values
                  </SelectItem>
                </SelectContent>
              </Select>
              {sceneTreeOf?.content === "id" ? (
                <>
                  <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                    Id cells
                  </span>
                  <Select
                    value={idCellScale}
                    items={{ normal: "Normal", same: "Same size" }}
                    onValueChange={(value) => {
                      if (value === "normal" || value === "same") setIdCellScale(value);
                    }}
                  >
                    <SelectTrigger
                      className="h-6 w-28 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
                      aria-label="Id cell size"
                      title="How the id projection's cells are sized: Normal scales each cell by its entry id; Same size draws every populated bin alike, since an id is a label rather than a magnitude"
                    >
                      <SelectValue>{idCellScale === "same" ? "Same size" : "Normal"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal" label="Normal" className="text-[10px]">
                        Normal
                      </SelectItem>
                      <SelectItem value="same" label="Same size" className="text-[10px]">
                        Same size
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </>
              ) : null}
            </>
          )}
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
              <MenuItem
                onClick={openStlExport}
                disabled={nestedScene}
                title={
                  nestedScene
                    ? "A nested mapping has no printable geometry yet: export the JSON instead"
                    : "Export the drawn geometry as STL"
                }
              >
                <Box className="h-3.5 w-3.5 shrink-0" />
                STL (3D printing)
              </MenuItem>
              <MenuItem onClick={openJsonExport}>
                <FileJson className="h-3.5 w-3.5 shrink-0" />
                JSON (nested object)
              </MenuItem>
            </MenuContent>
          </Menu>
          {/* Clear the 3D scene itself: its objects go, the 2D pads and the room are untouched, and the
              next draw puts the drawing back (see `clearScenePads`). */}
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={
              sceneTreeOf === undefined && padHistogramType(viewport.layout, scenePadId) === ""
            }
            title="Clear the 3D scene — the pads' objects are removed (the 2D pads stay)"
            onClick={() => {
              const ids = [...sentGenerations.current.keys()];
              sentGenerations.current.clear();
              clearScenePads(ids);
            }}
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear
          </Button>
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
