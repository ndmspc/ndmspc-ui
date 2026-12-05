/**
 * NDMSPC UI — viewport model.
 *
 * What a **pad** shows: a pad holds **tabs**, a tab holds **renderable objects**, and each object
 * says through its `kind` which renderer draws it (`src/lib/viewport/renderers`). Nothing here knows
 * about a transport: a caller — props, a websocket source, or a tool — hands the viewport a layout,
 * and the viewport hands back the **actions** a click produced.
 *
 * `kind` is deliberately an open string: a new renderer registers its id and immediately becomes
 * usable, without touching this file.
 */

/** One thing a pad can be told to do — what a click on a rendered object means. */
export interface NdmspcRenderAction {
  /** How to carry it out. `http` is the shape the ngnt tools already emit. */
  type: "http";
  /** HTTP verb (`PATCH`, `GET`, …). */
  method: string;
  /** Handler path, e.g. `ngnt/map` (the tool name with `/` instead of `_`). */
  path: string;
  /** Request content type, when the action carries a body. */
  contentType?: string;
  /** Request body, without the click's `args` (the caller merges them). */
  payload?: Record<string, unknown>;
  /**
   * Whether this action **starts a combination of its own**, so a caller must not attach the
   * combination it was clicked in. A tool's root action (`ngnt/open`, say) refuses a non-empty `path`,
   * and its reply carries the group/session to follow instead. The tool declares it; the client obeys.
   */
  root?: boolean;
  /**
   * How long to wait for this action's reply, in milliseconds; `0` or less waits without limit. A tool
   * declares it for an action whose length it cannot promise — an import over a sparse of unknown size —
   * so the client waits for the work rather than giving up on it.
   */
  timeoutMs?: number;
}

/** What a rendered object does when it is clicked, double-clicked or hovered. */
export interface NdmspcRenderHandlers {
  /** One action, or several run in order. */
  click?: NdmspcRenderAction | NdmspcRenderAction[];
  dblclick?: NdmspcRenderAction | NdmspcRenderAction[];
  hover?: NdmspcRenderAction | NdmspcRenderAction[];
}

/**
 * How a renderer reports what an object produced.
 *
 * `args` is the renderer's own account of *where* it happened, which only the renderer knows, and it
 * is numbered the way ROOT numbers things (a histogram's `bin` is 1-based, an `entry` is 0-based) so
 * a server can read it directly — see the jsroot renderer's `rootArgs`. The caller merges it into the
 * action's payload; the convention is the action's, not the viewport's, so a tool that wants another
 * shape passes its own `dispatch`.
 */
export type NdmspcActionReporter = (
  action: NdmspcRenderAction,
  args?: Record<string, unknown>,
) => void;

/**
 * One renderable object: the `kind` picks the renderer, `value` is that renderer's input (a jsroot
 * JSON string, a list of log lines, markdown text, any JSON, …).
 */
export interface NdmspcRenderable {
  /** The renderer's id (`jsroot`, `log`, `markdown`, `json`, …). */
  kind: string;
  /** What to draw — interpreted by the renderer the `kind` names. */
  value: unknown;
  /** The room's target when the envelope leaves the pad to the client. */
  targetPad?: string;
  /** Renderer-specific options (draw options, `minmaxMode`, `language`, …). */
  options?: Record<string, unknown>;
  /** What a click does; forwarded to the host as an action. */
  handlers?: NdmspcRenderHandlers;
  /** A name for the object, used as a tab label when it fills a tab of its own. */
  label?: string;
}

/** One tab of a pad: a label and the objects it shows (a log under a plot, say). */
export interface NdmspcPadTab {
  id: string;
  label: string;
  objects: NdmspcRenderable[];
}

/** One pad: a title and its tabs; `activeTabId` pins which tab is shown. */
export interface NdmspcPad {
  id: string;
  title?: string;
  tabs: NdmspcPadTab[];
  activeTabId?: string;
  /**
   * Whether new drawings add a tab (`true`, or undefined) or replace the previous one (`false`), so
   * the pad shows one drawing at a time. Set per pad (the header's toggle); a new pad starts from the
   * source's default.
   */
  addTabs?: boolean;
}

/** The pad a payload that names none goes to. */
export const NDMSPC_DEFAULT_PAD = "pad1";

/** The whole viewport: the pads to show, and the shape of the grid they sit in. */
export interface NdmspcPadLayout {
  pads: NdmspcPad[];
  /** Columns per page; `undefined` starts from one and lets `auto` growing fit the pads. */
  columns?: number;
  /** Rows per page; same as `columns`. */
  rows?: number;
  /**
   * Whether the grid grows to fit the pads as they fill (`undefined` is on). Growing only ever *adds*:
   * the pairs here are a floor, so a pad arriving never makes the grid jump smaller in either
   * direction. Off, the grid is exactly the shape it was given and further pads go on later pages.
   */
  auto?: boolean;
  /**
   * How many pads the grid has room for (`pad1` .. `padN`), one page at a time. `undefined` means
   * "as many as the pads need, rounded up to a whole page"; a larger value reserves empty pads.
   */
  maxPads?: number;
  /** Which page is shown (0-based); beyond the last page it is clamped. */
  page?: number;
  /**
   * The pad in hand: where an object that names no pad of its own goes, and the one a pad picker
   * shows. `undefined` means the caller's own default (the source's `defaultPad`, `pad1`). In
   * `rotate` mode it is the pad whose turn it is.
   */
  targetPad?: string;
  /**
   * How an object that names no pad is placed: `fixed` — every one of them goes to
   * {@link targetPad} — or `rotate`, where the pads in {@link rotatePads} take turns.
   */
  mode?: "fixed" | "rotate";
  /** The pads that take turns in `rotate` mode; empty leaves it with nothing to rotate. */
  rotatePads?: string[];
}

/** The grid a layout resolves to: its shape, the shown page, and what is in each of its cells. */
export interface NdmspcPadGrid {
  /** Cells per row. */
  columns: number;
  /** Rows per page. */
  rows: number;
  /** Cells per page (`columns × rows`). */
  perPage: number;
  /** How many pads the grid has room for in total (`pad1` .. `padSlots`). */
  slots: number;
  /** The page shown, clamped to what exists. */
  page: number;
  /** How many pages there are (always at least one). */
  pages: number;
  /** The shown page, row-major and `perPage` long; a cell with no pad is an empty pad. */
  cells: (NdmspcPad | undefined)[];
}

/** An empty layout, for an initial state. */
export function emptyLayout(): NdmspcPadLayout {
  return { pads: [] };
}

/**
 * The grid a layout resolves to, and which pad sits in each cell of the shown page.
 *
 * A pad whose id is `padN` takes cell `N - 1`, so the names a server sends (`pad1`, `pad2`, …) land
 * where they say and the pads in between stay visibly empty; a pad with any other id takes the next
 * free cell, so a caller-built layout (`left`, `right`) keeps its own order.
 *
 * The grid holds whole pages (`columns × rows` cells each). It is as large as the pads need — at
 * least one page, and `maxPads` pads when that asks for more — and further pads go on the next page.
 *
 * With `auto` (the default) it also grows to fit the pads, and only grows: the rows and columns it
 * starts from are a floor, so a pad arriving never makes the grid jump smaller in either direction.
 * Without it the grid is exactly the shape it was given, and pads past it go on later pages.
 */
export function layoutCells(layout: NdmspcPadLayout): NdmspcPadGrid {
  const pads = layout.pads;
  let columns = Math.max(1, layout.columns ?? 1);

  // Where each pad goes. A numbered pad asks for its own cell; a later pad that finds it taken — or a
  // pad with an id that names no cell — moves on, so no pad is lost to a collision.
  const placed = new Map<number, NdmspcPad>();
  let nextFree = 0;
  for (const pad of pads) {
    const number = padNumberOf(pad.id);
    let index = number === undefined ? nextFree : number - 1;
    while (placed.has(index)) index += 1;
    placed.set(index, pad);
    nextFree = Math.max(nextFree, index + 1);
  }

  const used = placed.size === 0 ? 0 : Math.max(...placed.keys()) + 1;
  // What the pads need, and what the grid must have room for: `maxPads` is a reservation for later
  // pages, not a reason to make the shown page bigger.
  const fit = Math.max(used, pads.length);
  const needed = Math.max(fit, layout.maxPads ?? 0);
  // The shape asked for, and where growing starts from: `auto` below only ever raises these.
  let rows = Math.max(1, layout.rows ?? 1);
  if (layout.auto !== false) {
    // Grow the shorter side, so the grid stays as square as it can while it fills. `columns * rows`
    // only ever rises: adding a pad cannot take a cell away from a pad that is already placed.
    while (columns * rows < fit) {
      if (columns <= rows) columns += 1;
      else rows += 1;
    }
  }
  const perPage = columns * rows;
  const slots = Math.max(needed, perPage);
  const pages = Math.max(1, Math.ceil(slots / perPage));
  const page = Math.min(Math.max(layout.page ?? 0, 0), pages - 1);

  const cells: (NdmspcPad | undefined)[] = new Array(perPage);
  for (let index = 0; index < perPage; index += 1)
    cells[index] = placed.get(page * perPage + index);

  return { columns, rows, perPage, slots, page, pages, cells };
}

/**
 * The cell a pad's id asks for, or `undefined` when the id is not one of the `padN` names.
 * Used to place pads and to keep them in grid order.
 */
export function padNumberOf(id: string): number | undefined {
  const match = /^pad(\d+)$/.exec(id);
  return match === null ? undefined : Number(match[1]);
}

/** The page a pad falls on in a grid, so a pad picker can go to it. */
export function pageOfPad(id: string, grid: NdmspcPadGrid): number {
  const number = padNumberOf(id);
  if (number === undefined) return grid.page;
  const page = Math.floor((number - 1) / grid.perPage);
  return Math.min(Math.max(page, 0), grid.pages - 1);
}
