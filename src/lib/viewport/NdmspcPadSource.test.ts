/**
 * The pad source: what a tool's payload turns into on screen.
 *
 * The display vocabulary is the `payload.pad` envelope — one, or a list of them — so these cases read
 * as what a viewer is told, not as what any particular tool sends. Nothing here needs a DOM, a server
 * or a browser.
 */
import { describe, expect, it } from "vitest";

import { NdmspcPadSource } from "./NdmspcPadSource";
import { layoutCells, pageOfPad } from "./types";
import type { NdmspcPad, NdmspcRenderAction } from "./types";

/** A pad that holds nothing, for the grid cases. */
const pad = (id: string): NdmspcPad => ({ id, tabs: [] });
/** `pad1` … `padN`, for the grid cases. */
const ranged = (count: number): NdmspcPad[] =>
  Array.from({ length: count }, (_, index) => pad(`pad${index + 1}`));

describe("the grid a layout resolves to", () => {
  it("keeps the order of ids that name no cell", () => {
    const grid = layoutCells({ pads: [pad("left"), pad("right")] });
    expect([grid.columns, grid.rows, grid.cells.map((cell) => cell?.id ?? null)]).toEqual([
      2,
      1,
      ["left", "right"],
    ]);
  });

  it("puts a numbered pad in the cell its name says", () => {
    // The fit is square-ish (four cells for a pad that asks for the third), and the cell it lands in
    // is the one its name says: the pads before it stay visibly empty.
    const grid = layoutCells({ pads: [pad("pad3")] });
    expect([grid.rows, grid.cells.map((cell) => cell?.id ?? null)]).toEqual([
      2,
      [null, null, "pad3", null],
    ]);
  });

  it("reserves whole pages up to max pads", () => {
    const grid = layoutCells({ pads: ranged(3), columns: 2, rows: 2, maxPads: 8 });
    expect([
      grid.perPage,
      grid.slots,
      grid.pages,
      grid.cells.map((cell) => cell?.id ?? null),
    ]).toEqual([4, 8, 2, ["pad1", "pad2", "pad3", null]]);
  });

  it("grows to fit the pads, and only grows", () => {
    // One pad, then a pad three cells away, then the one between them: the grid grows and then holds.
    // An arriving pad never reshapes it into something smaller — 2×2 must not become 3×1.
    const one = layoutCells({ pads: [pad("pad1")] });
    expect([one.rows, one.columns]).toEqual([1, 1]);
    const three = layoutCells({ pads: [pad("pad1"), pad("pad3")] });
    expect([three.rows, three.columns]).toEqual([2, 2]);
    const two = layoutCells({ pads: [pad("pad1"), pad("pad2"), pad("pad3")] });
    expect([two.rows, two.columns]).toEqual([2, 2]);
    // Growing the shorter side keeps it as square as it can be, rather than one long row.
    const five = layoutCells({ pads: ranged(5) });
    expect([five.rows, five.columns]).toEqual([2, 3]);
  });

  it("keeps exactly the grid it is given when growing is off", () => {
    const one = layoutCells({ pads: ranged(3), auto: false });
    expect([one.rows, one.columns]).toEqual([1, 1]);
    expect(one.pages).toBe(3);
    // The caller's own shape is exact as well, and pads past it go on later pages.
    const shaped = layoutCells({ pads: ranged(3), auto: false, columns: 2, rows: 2 });
    expect([shaped.rows, shaped.columns]).toEqual([2, 2]);
    expect(shaped.pages).toBe(1);
  });

  it("shows a later page, blank where no pad has claimed the cell", () => {
    const grid = layoutCells({ pads: ranged(7), columns: 2, rows: 2, page: 1, auto: false });
    expect([grid.page, grid.pages, grid.cells.map((cell) => cell?.id ?? null)]).toEqual([
      1,
      2,
      ["pad5", "pad6", "pad7", null],
    ]);
  });

  it("clamps a page past the end", () => {
    expect(layoutCells({ pads: ranged(7), columns: 2, rows: 2, page: 9, auto: false }).page).toBe(
      1,
    );
  });

  it("moves a pad on rather than dropping it when two claim one cell", () => {
    const grid = layoutCells({ pads: [pad("pad1"), pad("pad1")] });
    expect(grid.cells.map((cell) => cell?.id ?? null)).toEqual(["pad1", "pad1"]);
  });

  it("resolves an empty layout to one cell", () => {
    expect(layoutCells({ pads: [] }).cells).toEqual([undefined]);
  });

  it("knows which page a pad falls on", () => {
    const grid = layoutCells({ pads: ranged(7), columns: 2, rows: 2, auto: false });
    expect([pageOfPad("pad1", grid), pageOfPad("pad5", grid)]).toEqual([0, 1]);
    expect(pageOfPad("pad99", grid)).toBe(grid.pages - 1);
    expect(pageOfPad("left", { ...grid, page: 1 })).toBe(1);
  });
});

describe("reading a payload", () => {
  const action: NdmspcRenderAction = {
    type: "http",
    method: "PATCH",
    path: "a-tool/drill",
    contentType: "application/json",
    payload: { level: 1 },
  };

  it("lands an envelope in the pad and tab it names", () => {
    const source = new NdmspcPadSource();
    source.handle({
      pad: {
        pad: "pad9",
        tab: "Notes",
        kind: "markdown",
        value: "# hi",
        label: "notes",
        handlers: { click: [action, { type: "debug", message: "ignored" }] },
      },
    });

    expect(source.getState().layout.pads[0]).toEqual({
      id: "pad9",
      title: "pad9",
      tabs: [
        {
          id: "notes",
          label: "Notes",
          objects: [
            { kind: "markdown", value: "# hi", handlers: { click: [action] }, label: "notes" },
          ],
        },
      ],
      // What was placed is what the pad shows.
      activeTabId: "notes",
    });
  });

  it("lands a list of envelopes, one frame at a time", () => {
    const source = new NdmspcPadSource();
    source.handle({
      pad: [
        { pad: "pad9", tab: "Extra", kind: "log", value: ["a"] },
        { pad: "pad10", kind: "json", value: { a: 1 }, label: "second" },
      ],
    });
    expect(
      source.getState().layout.pads.map((entry) => [entry.id, entry.tabs.map((t) => t.label)]),
    ).toEqual([
      ["pad9", ["Extra"]],
      ["pad10", ["second"]],
    ]);
  });

  it("ignores every key a tool keeps to itself", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", kind: "log", value: [] }, map: { targetPad: "pad9" } });
    expect(source.getState().layout.pads[0]?.id).toBe("pad1");
  });

  it("does nothing with a payload that carries no envelope", () => {
    const source = new NdmspcPadSource();
    source.handle({ anything: { else: true } });
    expect(source.getState().layout.pads).toEqual([]);
  });

  it("replaces a tab by default and appends when asked", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Notes", kind: "log", value: ["one"] } });
    source.handle({ pad: { pad: "pad1", tab: "Other", kind: "log", value: ["two"] } });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual(["notes", "other"]);

    source.handle({ pad: { pad: "pad1", tab: "Notes", kind: "log", value: ["three"] } });
    expect(
      source.getState().layout.pads[0]?.tabs.map((tab) => [tab.id, tab.objects[0]?.value]),
    ).toEqual([
      ["notes", ["three"]],
      ["other", ["two"]],
    ]);

    source.handle({
      pad: { pad: "pad1", tab: "Notes", kind: "log", value: ["four"], append: true },
    });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual([
      "notes",
      "other",
      "notes-2",
    ]);
  });

  it("sends an object's action to the caller with the args it reported", () => {
    const sent: Array<{ path: string; args?: Record<string, unknown> }> = [];
    const source = new NdmspcPadSource({
      dispatch: (dispatched, args) => sent.push({ path: dispatched.path, args }),
    });
    source.dispatch(action, { bin: 7, cont: 3 });
    expect(sent).toEqual([{ path: "a-tool/drill", args: { bin: 7, cont: 3 } }]);
  });

  it("says so when an action has nowhere to go", () => {
    const source = new NdmspcPadSource();
    source.dispatch(action);
    expect(source.getState().error).toBe("PATCH a-tool/drill: no dispatch handler is wired up");
  });
});

describe("a log and a drawing on one pad", () => {
  it("keeps a log's updates to the log's own tab", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "one" } });
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "two" } });
    expect(
      source.getState().layout.pads[0]?.tabs.map((tab) => [tab.id, tab.objects[0]?.value]),
    ).toEqual([["feed", "two"]]);
  });

  it("does not let a log start beside a drawing, or wipe it", () => {
    // A live log is a feed, not a claim on the pad: a drawing there stays until a run takes the pad back.
    // Without this, every push either cleared the drawing or joined it as a second tab.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "waiting" } });
    source.handle({
      pad: {
        pad: "pad1",
        tab: "Report",
        kind: "jsroot",
        value: { _typename: "TCanvas" },
        replace: true,
      },
    });
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "more rows" } });

    const tabs = source.getState().layout.pads[0]?.tabs ?? [];
    expect(tabs.map((tab) => [tab.id, tab.objects[0]?.kind])).toEqual([["report", "jsroot"]]);
  });

  it("updates a log that shares a pad with a drawing", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "one" } });
    source.handle({ pad: { pad: "pad1", tab: "Plot", kind: "jsroot", value: {} } });
    source.handle({ pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "two" } });
    expect(
      source.getState().layout.pads[0]?.tabs.map((tab) => [tab.id, tab.objects[0]?.value]),
    ).toEqual([
      ["feed", "two"],
      ["plot", {}],
    ]);
  });

  it("lets a run take the pad back from a drawing", () => {
    // A run that resets the pad says `replace`: the feed owns it from then on.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Plot", kind: "jsroot", value: {}, replace: true } });
    source.handle({
      pad: { pad: "pad1", tab: "Feed", kind: "logstring", value: "fresh", replace: true },
    });
    expect(
      source.getState().layout.pads[0]?.tabs.map((tab) => [tab.id, tab.objects[0]?.kind]),
    ).toEqual([["feed", "logstring"]]);
  });
});

describe("the shown tab", () => {
  it("shows what it just placed, even beside older tabs", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("first");

    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("second");
  });

  it("keeps the first tab a payload of several puts in one pad", () => {
    // One showing, several tabs (a map's layers, an entry's objects): the pad shows the first, as it
    // always did — it does not jump to the last.
    const source = new NdmspcPadSource();
    source.handle({
      pad: [
        { pad: "pad1", tab: "Top", kind: "log", value: ["a"] },
        { pad: "pad1", tab: "Deeper", kind: "log", value: ["b"] },
      ],
    });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual(["top", "deeper"]);
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("top");
  });

  it("keeps the tab a user picked when a payload re-renders the pad", () => {
    // A mapping click draws its layers as tabs; clicking another point draws the same layers again, so
    // their content is replaced in place. The pad has to stay on the tab the user chose rather than
    // snap back to the first one the payload places.
    const source = new NdmspcPadSource();
    const layers = [
      { pad: "pad2", tab: "Top", kind: "log", value: ["a"] },
      { pad: "pad2", tab: "Deeper", kind: "log", value: ["b"] },
      { pad: "pad2", tab: "Deepest", kind: "log", value: ["c"] },
    ];
    source.handle({ pad: layers });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("top");

    source.setActiveTab("pad2", "deeper");
    source.handle({ pad: layers });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("deeper");
  });

  it("shows a single object a payload draws, even when its tab is already there", () => {
    // A browser click draws one object: the pad has to switch to it — clicking an object again brings
    // its tab back up rather than leaving the user on whatever tab they had selected.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });
    source.setActiveTab("pad1", "first");

    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b2"] } });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("second");
  });

  it("keeps the tab a drill revealed when the room reads its drawings back", () => {
    // A drill moves the pad on to the deeper layer; a state frame then replays the session's drawings.
    // A replay is not the reader moving, so it must not put the pad back on the first layer.
    const source = new NdmspcPadSource();
    const layers = [
      { pad: "pad2", tab: "Top", kind: "log", value: ["a"] },
      { pad: "pad2", tab: "Deeper", kind: "log", value: ["b"] },
    ];
    source.handle({ pad: layers });
    source.handle({
      reveal: true,
      pad: { pad: "pad2", tab: "Deeper", kind: "log", value: ["b2"] },
    });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("deeper");

    source.replay(layers);
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("deeper");
  });

  it("takes the first tab back when the replay does not carry the shown one", () => {
    // Nothing else is on offer: the pad cannot point at a tab that is gone.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad2", tab: "Gone", kind: "log", value: ["a"] } });
    source.replay([{ pad: "pad2", tab: "Fresh", kind: "log", value: ["b"] }]);
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("fresh");
  });

  it("drops the previous drawing when an envelope says replace", () => {
    // A server that composes the whole picture itself (the browser's overlay canvas, which already
    // holds every curve) marks the envelope `replace`, so the pad ends up with just that drawing rather
    // than accumulating one tab per projection.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual([
      "first",
      "second",
    ]);

    source.handle({
      pad: { pad: "pad1", tab: "Projection", kind: "jsroot", value: {}, replace: true },
    });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual(["projection"]);

    // And again: it replaces rather than accumulating.
    source.handle({
      pad: { pad: "pad1", tab: "Projection", kind: "jsroot", value: {}, replace: true },
    });
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual(["projection"]);
  });

  it("lets a caller pin the tab a user picked", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });

    source.setActiveTab("pad1", "first");
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("first");
    expect(source.getState().active).toEqual({ padId: "pad1", tabId: "first" });
  });

  it("stops pointing at a tab when the pad is cleared", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Only", kind: "log", value: ["a"] } });
    source.clear("pad1");
    expect(source.getState().layout.pads[0]?.activeTabId).toBeUndefined();
  });

  it("empties the cells only when the pads are replaced, which is what a group switch needs", () => {
    // `clear` keeps each pad in its cell (so a viewer can put content back); a view moving to another
    // tool group replaces the pads instead, or the group before it would leave its cells behind and a
    // one-pad browser would show four.
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "A", kind: "log", value: [] } });
    source.handle({ pad: { pad: "pad2", tab: "B", kind: "log", value: [] } });

    source.clear();
    expect(source.getState().layout.pads.map((pad) => pad.id)).toEqual(["pad1", "pad2"]);

    source.setLayout({ ...source.getState().layout, pads: [] });
    expect(source.getState().layout.pads).toEqual([]);
  });
});

describe("closing a tab", () => {
  it("removes it and shows another in its place", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("second");

    source.closeTab("pad1", "second");
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual(["first"]);
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("first");
  });

  it("keeps the shown tab when another one is closed", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "First", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad1", tab: "Second", kind: "log", value: ["b"] } });
    source.handle({ pad: { pad: "pad1", tab: "Third", kind: "log", value: ["c"] } });
    source.setActiveTab("pad1", "second");

    source.closeTab("pad1", "first");
    expect(source.getState().layout.pads[0]?.activeTabId).toBe("second");
    expect(source.getState().layout.pads[0]?.tabs.map((tab) => tab.id)).toEqual([
      "second",
      "third",
    ]);
  });

  it("leaves the pad in place, empty, when its last tab is closed", () => {
    const source = new NdmspcPadSource();
    source.handle({ pad: { pad: "pad1", tab: "Only", kind: "log", value: ["a"] } });
    source.closeTab("pad1", "only");
    expect(source.getState().layout.pads[0]?.tabs).toEqual([]);
    expect(source.getState().layout.pads[0]?.activeTabId).toBeUndefined();
  });
});

describe("where an object that names no pad goes", () => {
  it("uses the pad in hand, unless the envelope names one", () => {
    const source = new NdmspcPadSource();
    source.setLayout({ ...source.getState().layout, columns: 2, targetPad: "pad4" });
    source.handle({ pad: { kind: "log", value: [], label: "one" } });
    source.handle({ pad: { pad: "pad1", kind: "log", value: [], label: "two" } });
    expect(source.getState().layout.pads.map((entry) => entry.id)).toEqual(["pad1", "pad4"]);
  });

  it("hands the pads out in turn when rotating", () => {
    const source = new NdmspcPadSource();
    source.setLayout({
      ...source.getState().layout,
      columns: 2,
      mode: "rotate",
      rotatePads: ["pad1", "pad2"],
      targetPad: "pad1",
    });
    for (const value of ["a", "b", "c"]) source.handle({ pad: { kind: "log", value: [value] } });

    expect(
      source.getState().layout.pads.map((entry) => [entry.id, entry.tabs[0]?.objects[0]?.value]),
    ).toEqual([
      ["pad1", ["c"]],
      ["pad2", ["b"]],
    ]);
    expect(source.getState().layout.targetPad).toBe("pad2");
  });
});

describe("clearing", () => {
  it("empties a pad and keeps it, and keeps the grid it was shaped into", () => {
    const source = new NdmspcPadSource();
    source.setLayout({ ...source.getState().layout, columns: 2, rows: 2, targetPad: "pad2" });
    source.handle({ pad: { pad: "pad1", kind: "log", value: ["a"] } });
    source.handle({ pad: { pad: "pad2", kind: "log", value: ["b"] } });

    source.clear("pad1");
    expect(source.getState().layout.pads.map((entry) => [entry.id, entry.tabs.length])).toEqual([
      ["pad1", 0],
      ["pad2", 1],
    ]);

    source.clear();
    expect(source.getState().layout.pads.map((entry) => [entry.id, entry.tabs.length])).toEqual([
      ["pad1", 0],
      ["pad2", 0],
    ]);
    expect([
      source.getState().layout.columns,
      source.getState().layout.rows,
      source.getState().layout.targetPad,
    ]).toEqual([2, 2, "pad2"]);
  });
});
