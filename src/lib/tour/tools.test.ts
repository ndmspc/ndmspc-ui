import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinations } from "../room/types";
import { actionOfTool, groupOfTool, pathOfAction, toolTourSteps } from "./tools";

const TOOLS: NdmspcMcpTool[] = [
  { name: "browser_open", description: "Open a file.", inputSchema: {} },
  {
    name: "browser_browse",
    description: "Browse.",
    inputSchema: {},
    dependsOn: ["browser/open"],
    runButton: false,
    tutorial: {
      name: "Browse a ROOT file",
      description: "Open a file and draw a few of its objects.",
      steps: [
        { show: "group" },
        { show: "sessionNew" },
        { show: "sessionName" },
        { action: "browser/open", params: { file: "x.root" } },
        { action: "browser/browse", click: "hpx" },
        { show: "pads", body: "Now draw hpxpy. Click Next." },
        { action: "browser/browse", click: "hpxpy" },
        { show: "pads", body: "Now draw hprof. Click Next." },
        { action: "browser/browse", click: "hprof" },
        { show: "pads", body: "Now expand the ntuple. Click Next." },
        { action: "browser/browse", expand: "ntuple" },
        { action: "browser/browse", click: "ntuple/px" },
        { show: "pads" },
      ],
    },
  },
  { name: "ngnt_map", description: "Map.", inputSchema: {} },
];

const COMBINATIONS: NdmspcCombinations = {
  active: ["i1", "i2"],
  roots: [
    {
      id: "i1",
      action: "ngnt/open",
      label: "a.root",
      children: [
        { id: "i2", action: "ngnt/reshape", label: "r", children: [] },
        { id: "i3", action: "ngnt/reshape", label: "r2", children: [] },
      ],
    },
    { id: "i4", action: "browser/open", label: "b.root", children: [] },
  ],
};

describe("tool names", () => {
  it("reads a tool's group and its action key", () => {
    expect(groupOfTool("browser_browse")).toBe("browser");
    expect(actionOfTool(TOOLS[1]!)).toBe("browser/browse");
  });
});

describe("path of an action", () => {
  it("prefers the node on the active chain", () => {
    expect(pathOfAction(COMBINATIONS, "ngnt/reshape")).toEqual(["i1", "i2"]);
  });

  it("falls back to the first node with the action", () => {
    expect(pathOfAction(COMBINATIONS, "browser/open")).toEqual(["i4"]);
  });

  it("is empty when the room holds nothing", () => {
    expect(pathOfAction(null, "browser/open")).toEqual([]);
  });
});

describe("tool tour steps", () => {
  it("walks the tool's declared tutorial, one step per declared action", () => {
    const steps = toolTourSteps(TOOLS, "browser_browse");
    expect(steps.map((step) => step.id)).toEqual([
      "toolTour:0:show:group",
      "toolTour:1:show:sessionNew",
      "toolTour:2:show:sessionName",
      "toolTour:3:browser/open",
      "toolTour:4:browser/browse",
      "toolTour:5:show:pads",
      "toolTour:6:browser/browse",
      "toolTour:7:show:pads",
      "toolTour:8:browser/browse",
      "toolTour:9:show:pads",
      "toolTour:10:expand:ntuple",
      "toolTour:11:browser/browse",
      "toolTour:12:show:pads",
    ]);
    // The lead-in: choose the tool, start a new session, then name it. Each is the interaction, so no
    // Next — the + New appearing (or the dialog opening/closing) moves the step on.
    expect(steps[0]!.target).toBe("room-group");
    // It keeps its Next, but the card enables it only once the room is on the tool's own group.
    expect(steps[0]!.pickGroup).toBe("browser");
    expect(steps[1]!.target).toBe("room-session-new");
    expect(steps[1]!.next).toBe(false);
    expect(steps[1]!.advanceOn).toBe("session-dialog");
    expect(steps[2]!.target).toBe("session-dialog");
    expect(steps[2]!.next).toBe(false);
    // Open the file: point at Save & Run, with the declared arguments.
    expect(steps[3]!.target).toBe("save-run");
    expect(steps[3]!.focus).toEqual({ action: "browser/open", params: { file: "x.root" } });
    // Draw an object: point at its node, follow on when it draws, no Next; pads between.
    expect(steps[4]!.target).toBe("tree-node:hpx");
    expect(steps[4]!.draw).toBe(true);
    expect(steps[4]!.next).toBe(false);
    expect(steps[5]!.target).toBe("room-pads");
    expect(steps[6]!.target).toBe("tree-node:hpxpy");
    expect(steps[7]!.target).toBe("room-pads");
    expect(steps[7]!.body).toContain("Next");
    expect(steps[8]!.target).toBe("tree-node:hprof");
    expect(steps[9]!.target).toBe("room-pads");
    // Expand the ntuple: point at its expander and move on once the branches appear, then draw one.
    expect(steps[10]!.target).toBe("tree-expand:ntuple");
    expect(steps[10]!.expandChildrenOf).toBe("ntuple");
    expect(steps[10]!.next).toBe(false);
    expect(steps[11]!.target).toBe("tree-node:ntuple/px");
    expect(steps[12]!.target).toBe("room-pads");
  });

  it("offers no tour for a tool that declares none", () => {
    expect(toolTourSteps(TOOLS, "ngnt_map")).toHaveLength(0);
    expect(toolTourSteps(TOOLS, "nope")).toHaveLength(0);
  });

  it("drops the session steps when the room already has a session", () => {
    const ids = toolTourSteps(TOOLS, "browser_browse", true).map((step) => step.id);
    expect(ids).toEqual([
      "toolTour:0:show:group",
      "toolTour:3:browser/open",
      "toolTour:4:browser/browse",
      "toolTour:5:show:pads",
      "toolTour:6:browser/browse",
      "toolTour:7:show:pads",
      "toolTour:8:browser/browse",
      "toolTour:9:show:pads",
      "toolTour:10:expand:ntuple",
      "toolTour:11:browser/browse",
      "toolTour:12:show:pads",
    ]);
  });
});
