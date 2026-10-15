import { describe, expect, it } from "vitest";

import type { NdmspcCombinationNode } from "../room/types";
import type { RerunStep } from "./rerun";
import { combinationsOf, preselected, rerunStepsOf, toggleStep } from "./rerun";

function node(
  id: string,
  action: string,
  label: string,
  params: Record<string, unknown> = {},
  children: NdmspcCombinationNode[] = [],
): NdmspcCombinationNode {
  return { id, action, label, params, children };
}

/** A full `open → reshape → map` branch, the shape a room creates by running each step. */
const branch = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
  node("i3", "ngnt/reshape", "x ([[0,1]])", { binningName: "x", levels: [[0, 1]] }, [
    node("i5", "ngnt/map", "pad1", { mappingPad: "pad1" }),
  ]),
]);
const PATH = ["i1", "i3", "i5"];

/** A step, for the selection rules that do not need the tree. */
function step(depth: number, stale: boolean): RerunStep {
  return {
    depth,
    nodeId: `i${depth}`,
    action: `g/a${depth}`,
    short: `a${depth}`,
    label: `a${depth}`,
    params: {},
    stale,
    onServer: !stale,
  };
}

describe("rerunStepsOf", () => {
  it("marks nothing stale when the branch is the live chain", () => {
    const steps = rerunStepsOf({ roots: [branch], path: PATH, active: PATH });

    expect(steps.map((one) => one.action)).toEqual(["ngnt/open", "ngnt/reshape", "ngnt/map"]);
    expect(steps.every((one) => !one.stale)).toBe(true);
    expect(steps.every((one) => one.onServer)).toBe(true);
    expect(steps.map((one) => one.short)).toEqual(["open", "reshape", "map"]);
  });

  it("marks the whole suffix stale from the first step the live chain disagrees on", () => {
    const steps = rerunStepsOf({ roots: [branch], path: PATH, active: ["i1", "i9", "i10"] });

    expect(steps.map((one) => one.stale)).toEqual([false, true, true]);
    expect(steps[0].onServer).toBe(true);
    expect(steps[2].onServer).toBe(false);
  });

  it("treats a foreign or empty active chain as nothing live", () => {
    for (const active of [[], ["j1", "j2", "j3"]]) {
      const steps = rerunStepsOf({ roots: [branch], path: PATH, active });
      expect(steps.every((one) => one.stale)).toBe(true);
      expect(steps.every((one) => !one.onServer)).toBe(true);
    }
  });

  it("stops at an id that is not a real node (a draft the pane shows)", () => {
    const steps = rerunStepsOf({ roots: [branch], path: ["i1", "draft"], active: ["i1"] });

    expect(steps).toHaveLength(1);
    expect(steps[0].nodeId).toBe("i1");
    expect(steps[0].stale).toBe(false);
  });

  it("appends the steps saved past the last node, always stale and not on the server", () => {
    const steps = rerunStepsOf({
      roots: [branch],
      path: [],
      active: [],
      saved: {
        0: { action: "ngnt/open", values: { file: "b.root" } },
        1: { action: "ngnt/reshape", values: { binningName: "y" } },
      },
    });

    expect(steps.map((one) => [one.depth, one.action, one.draft === true, one.stale])).toEqual([
      [0, "ngnt/open", true, true],
      [1, "ngnt/reshape", true, true],
    ]);
    expect(steps[0].params).toEqual({ file: "b.root" });
    expect(steps[1].nodeId).toBe("");
    expect(steps[1].onServer).toBe(false);
  });

  it("uses a saved edit to an existing step instead of the node's own arguments", () => {
    const steps = rerunStepsOf({
      roots: [branch],
      path: PATH,
      active: PATH,
      saved: { 1: { action: "ngnt/reshape", values: { binningName: "y" } } },
    });

    expect(steps[1].nodeId).toBe("i3");
    expect(steps[1].params).toEqual({ binningName: "y" });
    // A saved step runs again, and so does everything below it.
    expect(steps.map((one) => one.stale)).toEqual([false, true, true]);
  });

  it("carries a step's own state, and keeps it through a saved edit", () => {
    const roots = [
      { ...node("i1", "ngnt/open", "a.root", { file: "a.root" }), state: { point: [1] } },
    ];

    const steps = rerunStepsOf({
      roots,
      path: ["i1"],
      active: ["i1"],
      saved: { 0: { action: "ngnt/open", values: { file: "b.root" } } },
    });

    expect(steps[0].state).toEqual({ point: [1] });
    // Editing the form does not undo where the step last landed: the state is the room's recording.
    expect(steps[0].params).toEqual({ file: "b.root" });
  });

  it("leaves state undefined for the steps that recorded nothing", () => {
    const steps = rerunStepsOf({ roots: [branch], path: PATH, active: PATH });

    expect(steps.every((one) => one.state === undefined)).toBe(true);
  });
});

describe("preselected", () => {
  it("selects the stale suffix and nothing when all is live", () => {
    expect(preselected([step(0, false), step(1, true), step(2, true)])).toEqual(new Set([1, 2]));
    expect(preselected([step(0, false), step(1, false)])).toEqual(new Set());
    expect(preselected([])).toEqual(new Set());
  });
});

describe("toggleStep", () => {
  it("checks a row and everything below it (the legacy rule)", () => {
    expect(toggleStep(new Set([1, 2]), 0, 3)).toEqual(new Set([0, 1, 2]));
  });

  it("unchecks a row and everything below it", () => {
    expect(toggleStep(new Set([0, 1, 2]), 0, 3)).toEqual(new Set([1, 2]));
    expect(toggleStep(new Set([1, 2]), 1, 3)).toEqual(new Set([2]));
    expect(toggleStep(new Set([1, 2]), 2, 3)).toEqual(new Set());
  });
});

describe("combinationsOf", () => {
  it("lists each root with its chain, following the live path where the room is on it", () => {
    const other = node("j1", "ngnt/open", "b.root", { file: "b.root" }, [
      node("j2", "ngnt/reshape", "y", { binningName: "y" }),
    ]);

    const combos = combinationsOf({ roots: [branch, other], active: PATH });

    expect(combos.map((one) => one.rootId)).toEqual(["i1", "j1"]);
    expect(combos[0].label).toBe("a.root");
    expect(combos[0].steps.map((one) => one.action)).toEqual([
      "ngnt/open",
      "ngnt/reshape",
      "ngnt/map",
    ]);
    expect(combos[0].stale).toBe(false);

    // The second combination is not live: its chain is followed through the first child, and it is stale.
    expect(combos[1].steps.map((one) => one.action)).toEqual(["ngnt/open", "ngnt/reshape"]);
    expect(combos[1].stale).toBe(true);
  });

  it("lists the picked combination as the picked branch, so its steps carry their own flags", () => {
    // The room is live on map i5; its sibling i6 is picked. The picked combination is shown as i6, so only
    // the shared prefix reads "on server" and the picked step itself does not.
    const twoMaps = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
      node("i3", "ngnt/reshape", "x", { binningName: "x" }, [
        node("i5", "ngnt/map", "pad1", { mappingPad: "pad1" }),
        node("i6", "ngnt/map", "pad2", { mappingPad: "pad2" }),
      ]),
    ]);

    const combos = combinationsOf({
      roots: [twoMaps],
      active: ["i1", "i3", "i5"],
      pickedPath: ["i1", "i3", "i6"],
    });

    expect(combos[0].steps.map((one) => one.nodeId)).toEqual(["i1", "i3", "i6"]);
    expect(combos[0].steps.map((one) => one.onServer)).toEqual([true, true, false]);
  });

  it("reads every open session as on server, not only the room's active chain", () => {
    const other = node("j1", "ngnt/open", "b.root", { file: "b.root" }, [
      node("j2", "ngnt/reshape", "y", { binningName: "y" }),
    ]);

    const combos = combinationsOf({
      roots: [branch, other],
      active: ["i1", "i3"], // the room is on the first session
      pickedPath: ["i1", "i3", "i5"],
      sessions: ["i1", "j1"], // both files are open
    });

    // The active session is diffed against `active`: its picked-off map is not live.
    expect(combos[0].steps.map((one) => one.onServer)).toEqual([true, true, false]);
    // The other session is open too, so its whole chain reads on server.
    expect(combos[1].steps.map((one) => one.onServer)).toEqual([true, true]);
  });

  it("lists a step configured but not created yet, from the pane's saved steps", () => {
    const combos = combinationsOf({
      roots: [branch],
      active: PATH,
      pickedPath: PATH,
      saved: { 3: { action: "ngnt/spectra", values: { axis: "pt" } } },
    });

    // The saved step past the branch's last node is listed, and it needs a run.
    expect(combos[0].steps.map((one) => [one.depth, one.action, one.draft === true])).toEqual([
      [0, "ngnt/open", false],
      [1, "ngnt/reshape", false],
      [2, "ngnt/map", false],
      [3, "ngnt/spectra", true],
    ]);
    expect(combos[0].stale).toBe(true);
  });
});
