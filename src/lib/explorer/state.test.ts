import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NdmspcCombinationNode } from "../room/types";
import type { NdmspcCombinationScope } from "./state";
import {
  addNext,
  advance,
  bindCombinationState,
  deeperThan,
  dropStaleSessions,
  focusApplies,
  forgetSavedSteps,
  getCombinationState,
  hasSavedState,
  newStep,
  padLayoutOf,
  pick,
  resetCombinationState,
  resolvePath,
  saveCombinationState,
  saveDraft,
  setFocus,
  setPadLayout,
  setView,
  withoutSavedFrom,
} from "./state";

function node(
  id: string,
  action: string,
  children: NdmspcCombinationNode[] = [],
): NdmspcCombinationNode {
  return { id, action, label: id, children };
}

/** i1 (open) → i2 (reshape) → i3 (map); i4 (open) → i5 (reshape). */
const ROOTS: NdmspcCombinationNode[] = [
  node("i1", "ngnt/open", [node("i2", "ngnt/reshape", [node("i3", "ngnt/map")])]),
  node("i4", "ngnt/open", [node("i5", "ngnt/reshape")]),
];

const A: NdmspcCombinationScope = { group: "ngnt", session: "i1" };
const B: NdmspcCombinationScope = { group: "ngnt", session: "i4" };

/** An in-memory `localStorage` so the save/load paths can be exercised without a DOM. */
const store = new Map<string, string>();

beforeEach(() => {
  resetCombinationState();
  store.clear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolvePath", () => {
  it("returns the pick when every node exists", () => {
    expect(resolvePath("i1", ["i1", "i2", "i3"], ROOTS, [])).toEqual(["i1", "i2", "i3"]);
  });

  it("trims a dangling tail to the deepest node that exists", () => {
    expect(resolvePath("i1", ["i1", "i2", "i9"], ROOTS, [])).toEqual(["i1", "i2"]);
  });

  it("an empty pick is a deliberate fresh root step, not a fallback", () => {
    expect(resolvePath("i1", [], ROOTS, ["i1", "i2"])).toEqual([]);
  });

  it("falls back to the room's live chain when nothing was picked and it is this session", () => {
    expect(resolvePath("i1", undefined, ROOTS, ["i1", "i2"])).toEqual(["i1", "i2"]);
  });

  it("falls back to the session root when nothing was picked and the live chain is another session", () => {
    expect(resolvePath("i4", undefined, ROOTS, ["i1", "i2"])).toEqual(["i4"]);
  });

  it("ignores a pick that is not rooted at this session", () => {
    expect(resolvePath("i1", ["i4", "i5"], ROOTS, [])).toEqual(["i1"]);
  });

  it("resolves to nothing for a session the tree does not hold", () => {
    expect(resolvePath("i9", undefined, ROOTS, [])).toEqual([]);
    expect(resolvePath("", undefined, ROOTS, [])).toEqual([]);
  });
});

describe("session isolation", () => {
  it("keeps each session's work under its own key", () => {
    saveDraft(A, 1, "ngnt/reshape", { binningName: "pt" });
    saveDraft(B, 1, "ngnt/reshape", { binningName: "eta" });

    const bySession = getCombinationState().bySession;
    expect(bySession["s:i1"]?.drafts[1]?.values).toEqual({ binningName: "pt" });
    expect(bySession["s:i4"]?.drafts[1]?.values).toEqual({ binningName: "eta" });
    expect(bySession["s:i1"]?.group).toBe("ngnt");
  });

  it("picking in one session leaves the other untouched", () => {
    saveDraft(A, 1, "ngnt/reshape", { binningName: "pt" });
    saveDraft(B, 1, "ngnt/reshape", { binningName: "eta" });

    pick(A, ["i1", "i2"]);

    const bySession = getCombinationState().bySession;
    expect(bySession["s:i1"]?.drafts).toEqual({});
    expect(bySession["s:i1"]?.pick).toEqual(["i1", "i2"]);
    expect(bySession["s:i4"]?.drafts[1]?.values).toEqual({ binningName: "eta" });
  });

  it("keys a group with no session yet under the group, not a shared empty session", () => {
    const emptyN = { group: "ngnt", session: "" };
    saveDraft(emptyN, 0, "ngnt/open", { file: "a.root" });

    expect(getCombinationState().bySession["g:ngnt"]?.drafts[0]?.values).toEqual({
      file: "a.root",
    });
    expect(getCombinationState().bySession["g:browser"]).toBeUndefined();
  });
});

describe("pick / newStep / addNext", () => {
  it("picking a branch discards drafts and the focus", () => {
    saveDraft(A, 1, "ngnt/reshape", {});
    setFocus({ group: "ngnt", session: "i1", action: "ngnt/reshape" });

    pick(A, ["i1", "i2"]);

    const work = getCombinationState().bySession["s:i1"];
    expect(work?.drafts).toEqual({});
    expect(work?.reveal).toBe(false);
    expect(getCombinationState().focus).toBeNull();
  });

  it("files a picked root under that root's session, not the shown one", () => {
    pick(A, ["i4"]);

    const bySession = getCombinationState().bySession;
    expect(bySession["s:i4"]?.pick).toEqual(["i4"]);
    expect(bySession["s:i1"]).toBeUndefined();
  });

  it("New step keeps the drafts above it and reveals a fresh form", () => {
    saveDraft(A, 1, "a", {});
    saveDraft(A, 2, "b", {});

    newStep(A, ["i1", "i2", "i3"], 2);

    const work = getCombinationState().bySession["s:i1"];
    expect(work?.drafts[1]?.action).toBe("a");
    expect(work?.drafts[2]).toBeUndefined();
    expect(work?.reveal).toBe(true);
    expect(work?.pick).toEqual(["i1", "i2"]);
  });

  it("addNext reveals a form below the step", () => {
    addNext(A, ["i1", "i2"], 1);

    const work = getCombinationState().bySession["s:i1"];
    expect(work?.reveal).toBe(true);
    expect(work?.pick).toEqual(["i1", "i2"]);
  });
});

describe("advance", () => {
  it("moves to the run's path, keeps the deeper tail and carries the replaced branch", () => {
    saveDraft(A, 1, "ngnt/reshape", { binningName: "pt" });
    saveDraft(A, 2, "ngnt/map", { mappingPad: "pad1" });
    saveDraft(A, 3, "ngnt/spectra", {});
    const carried = { 2: { action: "ngnt/map", values: { mappingPad: "pad2" } } };

    advance(A, ["i1", "i2"], carried);

    const work = getCombinationState().bySession["s:i1"];
    expect(work?.pick).toEqual(["i1", "i2"]);
    expect(work?.drafts[1]).toBeUndefined();
    expect(work?.drafts[2]?.values).toEqual({ mappingPad: "pad2" });
    expect(work?.drafts[3]?.action).toBe("ngnt/spectra");
    expect(work?.reveal).toBe(true);
  });

  it("does not clear the tour's focus", () => {
    setFocus({ group: "ngnt", session: "i1", action: "ngnt/map" });

    advance(A, ["i1", "i2"]);

    expect(getCombinationState().focus).not.toBeNull();
  });

  it("files a run that starts a new root under that root's session", () => {
    advance(A, ["i4"], {});

    const bySession = getCombinationState().bySession;
    expect(bySession["s:i4"]?.pick).toEqual(["i4"]);
    expect(bySession["s:i1"]).toBeUndefined();
  });

  it("clears the drafts of the session a new root was dispatched from", () => {
    saveDraft(A, 0, "ngnt/open", { file: "c.root" });

    advance(A, ["i4"], {});

    const bySession = getCombinationState().bySession;
    expect(bySession["s:i1"]?.drafts).toEqual({});
    expect(bySession["s:i4"]?.pick).toEqual(["i4"]);
  });
});

describe("draft slice helpers", () => {
  it("withoutSavedFrom keeps the levels above the depth", () => {
    expect(
      withoutSavedFrom({ 0: { action: "a", values: {} }, 2: { action: "b", values: {} } }, 1),
    ).toEqual({
      0: { action: "a", values: {} },
    });
  });

  it("deeperThan keeps the levels below the depth", () => {
    expect(
      deeperThan({ 0: { action: "a", values: {} }, 2: { action: "b", values: {} } }, 1),
    ).toEqual({
      2: { action: "b", values: {} },
    });
  });
});

describe("focus", () => {
  it("applies only to its own group and session", () => {
    const focus = { group: "browser", session: "i1", action: "browser/open" };
    expect(focusApplies(focus, { group: "browser", session: "i1" })).toBe(true);
    expect(focusApplies(focus, { group: "browser", session: "i4" })).toBe(false);
    expect(focusApplies(focus, { group: "ngnt", session: "i1" })).toBe(false);
    expect(focusApplies(null, { group: "browser", session: "i1" })).toBe(false);
  });

  it("a group-level focus (no session yet) applies to any session of the group", () => {
    const focus = { group: "browser", session: "", action: "browser/open" };
    expect(focusApplies(focus, { group: "browser", session: "i1" })).toBe(true);
    expect(focusApplies(focus, { group: "browser", session: "" })).toBe(true);
  });
});

describe("view and pads", () => {
  it("remembers the view", () => {
    setView("tools");
    expect(getCombinationState().view).toBe("tools");
    expect(getCombinationState().dirty).toBe(true);
  });

  it("merges a session's pad arrangement", () => {
    setPadLayout(A, { rows: 2, columns: 2 });
    setPadLayout(A, { page: 1 });
    expect(padLayoutOf(A)).toEqual({ rows: 2, columns: 2, page: 1 });
  });

  it("setting a focus does not mark the state dirty", () => {
    setFocus({ group: "ngnt", session: "i1", action: "ngnt/open" });
    expect(getCombinationState().dirty).toBe(false);
  });
});

describe("save and load", () => {
  it("round-trips the working state through storage", () => {
    bindCombinationState("room-1");
    saveDraft(A, 1, "ngnt/reshape", { binningName: "pt" });
    setPadLayout(A, { rows: 1, columns: 3 });
    setView("tools");

    expect(saveCombinationState()).toBe(true);
    expect(getCombinationState().dirty).toBe(false);
    expect(hasSavedState("room-1")).toBe(true);

    resetCombinationState();
    bindCombinationState("room-1");

    const state = getCombinationState();
    expect(state.view).toBe("tools");
    expect(state.bySession["s:i1"]?.drafts[1]?.values).toEqual({ binningName: "pt" });
    expect(state.bySession["s:i1"]?.pad).toEqual({ rows: 1, columns: 3 });
    expect(state.focus).toBeNull();
  });

  it("does nothing without a bound room", () => {
    expect(saveCombinationState()).toBe(false);
    expect(hasSavedState("")).toBe(false);
  });

  it("drops saved state for sessions the room no longer has", () => {
    bindCombinationState("room-1");
    saveDraft(A, 1, "ngnt/reshape", { binningName: "pt" });
    saveDraft(B, 1, "ngnt/reshape", { binningName: "y" });
    saveCombinationState();

    // i4 is gone from the room; i1 is still there.
    dropStaleSessions(["i1"]);

    expect(getCombinationState().bySession["s:i1"]).toBeDefined();
    expect(getCombinationState().bySession["s:i4"]).toBeUndefined();

    // The stored document is clean too: what a later entry restores holds no stale session.
    resetCombinationState();
    bindCombinationState("room-1");
    expect(getCombinationState().bySession["s:i1"]).toBeDefined();
    expect(getCombinationState().bySession["s:i4"]).toBeUndefined();
  });

  it("keeps group-scoped records when pruning sessions", () => {
    bindCombinationState("room-1");
    saveDraft({ group: "ngnt", session: "" }, 1, "ngnt/reshape", { binningName: "pt" });
    saveDraft(A, 1, "ngnt/reshape", { binningName: "y" });

    dropStaleSessions([]);

    expect(getCombinationState().bySession["g:ngnt"]).toBeDefined();
    expect(getCombinationState().bySession["s:i1"]).toBeUndefined();
  });

  it("ignores a saved document that is not the shape it should be", () => {
    store.set("ndmspc.state:bad", JSON.stringify({ v: 2, bySession: {} }));
    bindCombinationState("bad");
    expect(getCombinationState().bySession).toEqual({});
  });
});

describe("following a room (a read-only link)", () => {
  it("starts with no branch of its own, so the room's live chain is what it shows", () => {
    bindCombinationState("room-1");
    pick(A, ["i1", "i2"]);
    saveDraft(A, 2, "ngnt/map", { binningName: "y" });
    expect(saveCombinationState()).toBe(true);

    // The same room, entered as a link that may only look: the stored pick and the stored step are the
    // writing side's, and taking them would park this pane on a step the room has left.
    resetCombinationState();
    bindCombinationState("room-1", true);

    const work = getCombinationState().bySession["s:i1"];
    expect(work?.pick).toBeUndefined();
    expect(work?.drafts).toEqual({});
    // No pick is what `resolvePath` reads as "follow the room".
    expect(resolvePath("i1", work?.pick, ROOTS, ["i1", "i2", "i3"])).toEqual(["i1", "i2", "i3"]);
  });

  it("keeps nothing of its own, so it cannot write over the writing side's state", () => {
    bindCombinationState("room-1");
    pick(A, ["i1", "i2"]);
    expect(saveCombinationState()).toBe(true);

    resetCombinationState();
    bindCombinationState("room-1", true);
    pick(A, ["i1"]); // looking around is allowed, and stays in memory
    expect(saveCombinationState()).toBe(false);

    // What the writing side stored is untouched.
    resetCombinationState();
    bindCombinationState("room-1");
    expect(getCombinationState().bySession["s:i1"]?.pick).toEqual(["i1", "i2"]);
  });
});

describe("forgetSavedSteps", () => {
  it("drops every step saved, in every session, and keeps the picks and the views", () => {
    bindCombinationState("room-1");
    pick(A, ["i1", "i2"]);
    saveDraft(A, 2, "ngnt/map", { binningName: "y" });
    saveDraft(B, 1, "ngnt/reshape", { binningName: "x" });
    saveDraft({ group: "ngnt", session: "" }, 1, "ngnt/reshape", { binningName: "pt" });
    setView("tools");

    forgetSavedSteps();

    const state = getCombinationState();
    expect(state.bySession["s:i1"]?.drafts).toEqual({});
    expect(state.bySession["s:i4"]?.drafts).toEqual({});
    expect(state.bySession["g:ngnt"]?.drafts).toEqual({});
    // The branch picked and the view shown are not steps, so they stay where they were.
    expect(state.bySession["s:i1"]?.pick).toEqual(["i1", "i2"]);
    expect(state.view).toBe("tools");
  });

  it("is written out, so a reload does not bring them back", () => {
    bindCombinationState("room-1");
    saveDraft(A, 1, "ngnt/reshape", { binningName: "y" });

    forgetSavedSteps();
    const written = saveCombinationState();
    expect(written).toBe(true);

    resetCombinationState();
    bindCombinationState("room-1");
    expect(getCombinationState().bySession["s:i1"]?.drafts).toEqual({});
  });
});
