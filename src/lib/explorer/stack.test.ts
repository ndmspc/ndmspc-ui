import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinationNode } from "../room/types";
import { stackOf } from "./stack";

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
    });

    expect(stack).toHaveLength(2);
    expect(stack[1].action).toBe("ngnt/reshape");
    expect(stack[1].nodeId).toBe(""); // nothing picked at this level yet
    expect(stack[1].options.map((one) => one.label)).toEqual(["x ([[0,1]])", "[[0],[1,2]]"]);
    expect(stack[1].options.every((one) => !one.hasChildren)).toBe(true);
    // Nothing picked, so the fields are the action's defaults.
    expect(stack[1].values).toEqual({ binningName: "pt" });
  });

  it("takes the server's defaults when the picked parent has nothing below it", () => {
    const stack = stackOf({
      roots: [fileA],
      path: ["i1"],
      tools: TOOLS,
      workspace: null,
      readOnly: false,
    });

    expect(stack).toHaveLength(2);
    expect(stack[1].action).toBe("ngnt/reshape");
    expect(stack[1].options).toEqual([]);
    expect(stack[1].values).toEqual({ binningName: "pt" });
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
