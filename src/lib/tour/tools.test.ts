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
        {
          show: "stepBlock",
          action: "browser/open",
          params: { file: "x.root" },
          body: "This is a step.",
        },
        // The cards after it describe the step it opened, so they name no action: the tour carries the step
        // from card to card, and a card only names one when it is about a different step.
        { show: "stepIdentifier", body: "Which step this is." },
        { show: "stepName" },
        { show: "field:file", body: "Put a file here." },
        { show: "saveAndRun", body: "Press Save & Run." },
        {
          show: "browseStep",
          action: "browser/browse",
          body: "The file is open, and this step was added for it.",
        },
        { action: "browser/browse", click: "hpx" },
        { show: "pads", body: "Now draw hpxpy. Click Next." },
        { action: "browser/browse", click: "hpxpy" },
        { show: "pads", body: "Now expand the ntuple. Click Next." },
        { action: "browser/browse", expand: "ntuple" },
        { action: "browser/browse", click: "ntuple/px" },
        { show: "pads" },
        // The user's own step, on a file the tour names so it can go on with the tree that file builds.
        { show: "ownFile", body: "Open graph.root." },
        { show: "stepBlock", action: "browser/open", params: { file: "graph.root" } },
        { show: "saveAndRun", body: "Run it." },
        { show: "browseStep", action: "browser/browse" },
        { action: "browser/browse", click: "Graph" },
        { show: "pads", body: "A graph from your file. Click Next." },
        { action: "browser/browse", click: "c1" },
        { show: "pads", body: "And its canvas — the tour ends here." },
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
      "toolTour:2:show:stepBlock",
      "toolTour:3:show:stepIdentifier",
      "toolTour:4:show:stepName",
      "toolTour:5:show:field:file",
      "toolTour:6:show:saveAndRun",
      "toolTour:7:show:browseStep",
      "toolTour:8:browser/browse",
      "toolTour:9:show:pads",
      "toolTour:10:browser/browse",
      "toolTour:11:show:pads",
      "toolTour:12:expand:ntuple",
      "toolTour:13:browser/browse",
      "toolTour:14:show:pads",
      "toolTour:15:show:ownFile",
      "toolTour:16:show:stepBlock",
      "toolTour:17:show:saveAndRun",
      "toolTour:18:show:browseStep",
      "toolTour:19:browser/browse",
      "toolTour:20:show:pads",
      "toolTour:21:browser/browse",
      "toolTour:22:show:pads",
    ]);
    // The lead-in: choose the tool, start a new session. Pressing New is the interaction, so no Next —
    // the session appearing in the picker moves the step on.
    expect(steps[0]!.target).toBe("room-group");
    // It keeps its Next, but the card enables it only once the room is on the tool's own group.
    expect(steps[0]!.pickGroup).toBe("browser");
    expect(steps[1]!.target).toBe("save-run");
    expect(steps[1]!.next).toBe(false);
    expect(steps[1]!.advanceOn).toBe("session-picker");
    // The open step, one piece at a time: the step, its name, the file argument, then the button. The form
    // is filled with the declared arguments throughout, so each of these has something to point at.
    expect(steps[2]!.target).toBe("step-block");
    expect(steps[2]!.focus).toEqual({ action: "browser/open", params: { file: "x.root" } });
    expect(steps[2]!.body).toBe("This is a step.");
    // The step's own identifier. It names no action and neither do the cards after it: each carries the
    // step the previous card opened, so the tour does not let go of the step between cards.
    expect(steps[3]!.target).toBe("step-identifier");
    expect(steps[3]!.focus).toEqual({ action: "browser/open", params: { file: "x.root" } });
    expect(steps[4]!.target).toBe("step-name");
    expect(steps[4]!.focus).toEqual({ action: "browser/open", params: { file: "x.root" } });
    expect(steps[5]!.target).toBe("field:file");
    expect(steps[5]!.title).toBe("File");
    expect(steps[5]!.body).toBe("Put a file here.");
    // The button the user presses: no Next, and it moves on when the run has produced the next step.
    expect(steps[6]!.target).toBe("save-run");
    expect(steps[6]!.next).toBe(false);
    expect(steps[6]!.waitForNext).toBe(true);
    expect(steps[6]!.focus).toEqual({ action: "browser/open", params: { file: "x.root" } });
    // The step the run created, framed as a whole: what the room did with the file. The step under the
    // tour's focus is the one framed, so this card is about the browse step, not the open one.
    expect(steps[7]!.target).toBe("step-block");
    expect(steps[7]!.focus).toEqual({ action: "browser/browse" });
    expect(steps[7]!.body).toBe("The file is open, and this step was added for it.");
    // Draw an object: point at its node, follow on when it draws, no Next; pads between.
    expect(steps[8]!.target).toBe("tree-node:hpx");
    expect(steps[8]!.draw).toBe(true);
    expect(steps[8]!.next).toBe(false);
    expect(steps[9]!.target).toBe("room-pads");
    expect(steps[10]!.target).toBe("tree-node:hpxpy");
    expect(steps[11]!.target).toBe("room-pads");
    expect(steps[11]!.body).toContain("Next");
    // Expand the ntuple: point at its expander and move on once the branches appear, then draw one.
    expect(steps[12]!.target).toBe("tree-expand:ntuple");
    expect(steps[12]!.expandChildrenOf).toBe("ntuple");
    expect(steps[12]!.next).toBe(false);
    expect(steps[13]!.target).toBe("tree-node:ntuple/px");
    expect(steps[14]!.target).toBe("room-pads");
    // The tour ends where the user takes over: the open step's own row.
    expect(steps[15]!.target).toBe("own-step");
    expect(steps[15]!.body).toBe("Open graph.root.");
    // The user's own file, told as the first one was: the tour names it so it can go on with the tree that
    // file builds - a second session, so naming the action is what puts the tour on it.
    expect(steps[16]!.target).toBe("step-block");
    expect(steps[16]!.focus).toEqual({ action: "browser/open", params: { file: "graph.root" } });
    expect(steps[17]!.target).toBe("save-run");
    expect(steps[17]!.next).toBe(false);
    expect(steps[17]!.waitForNext).toBe(true);
    expect(steps[17]!.focus).toEqual({ action: "browser/open", params: { file: "graph.root" } });
    expect(steps[18]!.target).toBe("step-block");
    expect(steps[18]!.focus).toEqual({ action: "browser/browse" });
    expect(steps[19]!.target).toBe("tree-node:Graph");
    expect(steps[19]!.draw).toBe(true);
    expect(steps[20]!.target).toBe("room-pads");
    expect(steps[21]!.target).toBe("tree-node:c1");
    expect(steps[22]!.target).toBe("room-pads");
    expect(steps[22]!.body).toContain("the tour ends here");
  });

  it("offers no tour for a tool that declares none", () => {
    expect(toolTourSteps(TOOLS, "ngnt_map")).toHaveLength(0);
    expect(toolTourSteps(TOOLS, "nope")).toHaveLength(0);
  });

  it("drops the session steps when the room already has a session", () => {
    const ids = toolTourSteps(TOOLS, "browser_browse", true).map((step) => step.id);
    expect(ids).toEqual([
      "toolTour:0:show:group",
      "toolTour:2:show:stepBlock",
      "toolTour:3:show:stepIdentifier",
      "toolTour:4:show:stepName",
      "toolTour:5:show:field:file",
      "toolTour:6:show:saveAndRun",
      "toolTour:7:show:browseStep",
      "toolTour:8:browser/browse",
      "toolTour:9:show:pads",
      "toolTour:10:browser/browse",
      "toolTour:11:show:pads",
      "toolTour:12:expand:ntuple",
      "toolTour:13:browser/browse",
      "toolTour:14:show:pads",
      "toolTour:15:show:ownFile",
      "toolTour:16:show:stepBlock",
      "toolTour:17:show:saveAndRun",
      "toolTour:18:show:browseStep",
      "toolTour:19:browser/browse",
      "toolTour:20:show:pads",
      "toolTour:21:browser/browse",
      "toolTour:22:show:pads",
    ]);
  });

  it("leaves out the obsolete session-name step an older room still declares", () => {
    const legacy: NdmspcMcpTool[] = [
      {
        name: "browser_browse",
        description: "",
        inputSchema: {},
        tutorial: {
          name: "Legacy tour",
          description: "A room that still names its session.",
          steps: [{ show: "sessionNew" }, { show: "sessionName" }, { show: "pads" }],
        },
      },
    ];

    // The step is gone, and the ones around it keep the ids their own positions gave them.
    expect(toolTourSteps(legacy, "browser_browse").map((step) => step.id)).toEqual([
      "toolTour:0:show:sessionNew",
      "toolTour:2:show:pads",
    ]);
  });
});
