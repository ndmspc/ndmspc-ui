import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinationNode } from "../room/types";
import { carriedDrafts, stackOf } from "./stack";

/** The `ngnt` pipeline as a room declares it: open → reshape → map. */
const TOOLS: NdmspcMcpTool[] = [
  {
    name: "ngnt_open",
    description: "",
    inputSchema: { properties: { file: { type: "string", default: "a.root" } } },
  },
  {
    name: "ngnt_reshape",
    description: "",
    inputSchema: { properties: { binningName: { type: "string", enum: ["pt"], default: "pt" } } },
    dependsOn: ["ngnt/open"],
  },
  {
    name: "ngnt_map",
    description: "",
    inputSchema: { properties: { mappingPad: { type: "string", default: "pad1" } } },
    dependsOn: ["ngnt/reshape"],
  },
];

function node(
  id: string,
  action: string,
  label: string,
  params: Record<string, unknown> = {},
  children: NdmspcCombinationNode[] = [],
): NdmspcCombinationNode {
  return { id, action, label, params, children };
}

/** A file that has been opened, with nothing under it. */
const fileA = node("i1", "ngnt/open", "a.root", { file: "a.root" });
/** A second file, so the first level has a list. */
const fileB = node("i2", "ngnt/open", "b.root", { file: "b.root" });

describe("stackOf", () => {
  it("describes one level from the server's defaults when nothing exists yet", () => {
    const stack = stackOf({ roots: [], path: [], tools: TOOLS, workspace: null, readOnly: false });

    expect(stack).toHaveLength(1);
    expect(stack[0].action).toBe("ngnt/open");
    expect(stack[0].nodeId).toBe("");
    expect(stack[0].values).toEqual({ file: "a.root" });
    expect(stack[0].options).toEqual([]);
  });

  it("lists the files at the first level, and shows a picked file's own arguments", () => {
    const stack = stackOf({
      roots: [fileA, fileB],
      path: ["i2"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
    });

    expect(stack[0].nodeId).toBe("i2");
    // The node's arguments, not the schema's defaults: this element describes the step that exists.
    expect(stack[0].values).toEqual({ file: "b.root" });
    expect(stack[0].options.map((one) => one.label)).toEqual(["a.root", "b.root"]);
    expect(stack[0].options.map((one) => one.id)).toEqual(["i1", "i2"]);
  });

  it("offers the configurations of the level below, under the picked parent", () => {
    const parent = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
      node("i3", "ngnt/reshape", "x ([[0,1]])", { binningName: "x", levels: [[0, 1]] }),
      node("i4", "ngnt/reshape", "[[0],[1,2]]", { binningName: "y" }),
    ]);

    const stack = stackOf({
      roots: [parent, fileB],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
      // The level below has configurations, so the caller (the step's **+**) asks for it.
      showNext: true,
    });

    expect(stack).toHaveLength(2);
    expect(stack[1].action).toBe("ngnt/reshape");
    expect(stack[1].nodeId).toBe(""); // nothing picked at this level yet
    expect(stack[1].options.map((one) => one.label)).toEqual(["x ([[0,1]])", "[[0],[1,2]]"]);
    expect(stack[1].options.every((one) => !one.hasChildren)).toBe(true);
    // Nothing picked, so the fields are the action's defaults.
    expect(stack[1].values).toEqual({ binningName: "pt" });
  });

  it("starts a later session on the action's defaults too", () => {
    const stack = stackOf({
      roots: [fileA, fileB],
      path: [],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
      showNext: true,
    });

    // The first level is the session, and one already exists: a second opens on the same sample file
    // rather than empty (the fields carry the default, so nothing has to be typed to run it again).
    expect(stack[0].nodeId).toBe("");
    expect(stack[0].options.map((one) => one.id)).toEqual(["i1", "i2"]);
    expect(stack[0].values).toEqual({ file: "a.root" });
  });

  it("takes the server's defaults when the picked parent has nothing below it", () => {
    const stack = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
      showNext: true,
    });

    expect(stack).toHaveLength(2);
    expect(stack[1].action).toBe("ngnt/reshape");
    expect(stack[1].options).toEqual([]);
    expect(stack[1].values).toEqual({ binningName: "pt" });
  });

  it("shows only the next step of a saved chain, one stage at a time", () => {
    // The room has the open; the reshape and map were saved in the pane (not created yet).
    const saved = {
      1: { action: "ngnt/reshape", values: { binningName: "x" } },
      2: { action: "ngnt/map", values: { mappingPad: "pad2" } },
    };

    const stack = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
      saved,
    });

    // Only the next step that does not exist is shown — the map saved below the reshape waits until the
    // reshape has run, so the pane is a step-by-step runner rather than walking the whole saved chain.
    expect(stack.map((one) => one.action)).toEqual(["ngnt/open", "ngnt/reshape"]);
    expect(stack[0].nodeId).toBe("i1");
    expect(stack[1].nodeId).toBe("");
    expect(stack[1].draft).toBe(true);
    expect(stack[1].values).toEqual({ binningName: "x" });
  });

  it("stops at the last step that exists unless the next level is asked for", () => {
    // No `showNext`: the pane shows only the steps on the branch — a re-made step must not drag the
    // step its predecessor had back into view.
    const stopped = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
    });

    expect(stopped.map((one) => one.action)).toEqual(["ngnt/open"]);

    // `showNext` is the step's **+**: the next action's form appears, still unpicked.
    const asked = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
      showNext: true,
    });

    expect(asked.map((one) => one.action)).toEqual(["ngnt/open", "ngnt/reshape"]);
    expect(asked[1].nodeId).toBe("");
  });

  it("walks on while a pick is there, and stops where nothing may follow", () => {
    const parent = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
      node("i3", "ngnt/reshape", "x", { binningName: "x" }, [
        node("i5", "ngnt/map", "pad1", { mappingPad: "pad1" }),
      ]),
    ]);

    const stack = stackOf({
      roots: [parent],
      path: ["i1", "i3", "i5"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
    });

    // open, reshape, map — and no fourth: nothing depends on `ngnt/map`.
    expect(stack.map((one) => one.action)).toEqual(["ngnt/open", "ngnt/reshape", "ngnt/map"]);
    expect(stack[2].nodeId).toBe("i5");
    expect(stack[2].values).toEqual({ mappingPad: "pad1" });
    // The level lists what exists there — the picked map itself, as the first level lists its file.
    expect(stack[2].options.map((one) => one.id)).toEqual(["i5"]);
  });

  it("offers nothing to add over a read-only link", () => {
    // Nothing picked and nothing may be started: no element at all.
    expect(
      stackOf({ roots: [fileA], path: [], tools: TOOLS, workspace: null, readOnly: true }),
    ).toEqual([]);

    // A picked step is still described — a level's list is read, not written.
    const stack = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: true,
    });
    expect(stack).toHaveLength(1);
    expect(stack[0].nodeId).toBe("i1");
  });

  it("describes nothing for a group that is not a combination", () => {
    expect(stackOf({ roots: [], path: [], tools: [], workspace: null, readOnly: false })).toEqual(
      [],
    );
  });
});

/** A whole open → reshape → map → spectra branch, the shape a room holds once it has been built. */
const full = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
  node("i3", "ngnt/reshape", "x", { binningName: "x" }, [
    node("i5", "ngnt/map", "pad1", { mappingPad: "pad1" }, [
      node("i7", "ngnt/spectra", "pt", { parameters: ["pt"] }),
    ]),
  ]),
]);

describe("carriedDrafts", () => {
  it("carries the chain below a replaced node into the branch that replaced it", () => {
    // reshape (i3) was re-run with new arguments, landing on a sibling (i9): the map and spectra that
    // hung below it follow, with the arguments they had.
    const carried = carriedDrafts([full], ["i1", "i3"], ["i1", "i9"]);

    expect(carried).toEqual({
      2: { action: "ngnt/map", values: { mappingPad: "pad1" } },
      3: { action: "ngnt/spectra", values: { parameters: ["pt"] } },
    });
  });

  it("follows the old branch's own picks below the branch point", () => {
    const twoMaps = node("i1", "ngnt/open", "a.root", { file: "a.root" }, [
      node("i3", "ngnt/reshape", "x", { binningName: "x" }, [
        node("i5", "ngnt/map", "pad1", { mappingPad: "pad1" }),
        node("i6", "ngnt/map", "pad2", { mappingPad: "pad2" }),
      ]),
    ]);

    // The user had picked the second map; reconfiguring the reshape carries that one, not the first.
    expect(carriedDrafts([twoMaps], ["i1", "i3", "i6"], ["i1", "i9"])).toEqual({
      2: { action: "ngnt/map", values: { mappingPad: "pad2" } },
    });
  });

  it("carries only what is below the reconfigured step", () => {
    // Reconfiguring the map (i5 → sibling) carries its spectra, not the map itself.
    expect(carriedDrafts([full], ["i1", "i3", "i5"], ["i1", "i3", "i9"])).toEqual({
      3: { action: "ngnt/spectra", values: { parameters: ["pt"] } },
    });
  });

  it("carries nothing when the run only extended the branch, or replaced a leaf", () => {
    // Extended: map was created under the reshape; nothing was replaced.
    expect(carriedDrafts([full], ["i1", "i3"], ["i1", "i3", "i5"])).toEqual({});
    // Replaced a leaf: the spectra had nothing below it.
    expect(carriedDrafts([full], ["i1", "i3", "i5", "i7"], ["i1", "i3", "i5", "i9"])).toEqual({});
  });
});
