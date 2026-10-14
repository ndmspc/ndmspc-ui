import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool, NdmspcTutorial } from "../mcp";
import type { NdmspcCombinations } from "../room/types";
import {
  actionOfTool,
  groupOfTool,
  pathOfAction,
  toolTourSteps,
  tourIdOf,
  tourTree,
} from "./tools";

const TOOLS: NdmspcMcpTool[] = [
  { name: "browser_open", description: "Open a file.", inputSchema: {} },
  {
    name: "browser_browse",
    description: "Browse.",
    inputSchema: {},
    dependsOn: ["browser/open"],
    runButton: false,
    tutorials: [
      {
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
    ],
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

  it("names a tour by its tool and its place in that tool's list", () => {
    // A tool may declare several tours, so the tool alone would put two tours under one finished mark.
    expect(tourIdOf("browser_browse", 0)).toBe("browser_browse#0");
    expect(tourIdOf("browser_browse", 1)).not.toBe(tourIdOf("browser_browse", 0));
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
    // The button the user presses: no Next, and it holds for the run itself — the room going busy and quiet
    // again is what moves the tour on, not the first thing the run draws.
    expect(steps[6]!.target).toBe("save-run");
    expect(steps[6]!.next).toBe(false);
    expect(steps[6]!.waitForIdle).toBe(true);
    expect(steps[6]!.waitForNext).toBeUndefined();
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
    expect(steps[17]!.waitForIdle).toBe(true);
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
    const ids = toolTourSteps(TOOLS, "browser_browse", 0, true).map((step) => step.id);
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
        tutorials: [
          {
            name: "Legacy tour",
            description: "A room that still names its session.",
            steps: [{ show: "sessionNew" }, { show: "sessionName" }, { show: "pads" }],
          },
        ],
      },
    ];

    // The step is gone, and the ones around it keep the ids their own positions gave them.
    expect(toolTourSteps(legacy, "browser_browse").map((step) => step.id)).toEqual([
      "toolTour:0:show:sessionNew",
      "toolTour:2:show:pads",
    ]);
  });

  it("drops the Next from a step that declares none", () => {
    const tool: NdmspcMcpTool[] = [
      {
        name: "browser_browse",
        description: "",
        inputSchema: {},
        tutorials: [
          {
            name: "Copy the path",
            description: "",
            steps: [
              // A card about a control the user presses: pressing it is the step, and what that press does
              // (closing the dialog) moves the tour on — so nothing invites walking past it.
              { show: "field:storage:copy", next: false },
              { show: "pads" },
            ],
          },
        ],
      },
    ];

    const steps = toolTourSteps(tool, "browser_browse");
    expect(steps[0]!.target).toBe("field:storage:copy");
    expect(steps[0]!.next).toBe(false);
    // A step that says nothing keeps its Next.
    expect(steps[1]!.next).not.toBe(false);
  });

  it("addresses a pad by name, and titles a card as the form labels the field", () => {
    /** One card, as a tool would declare it, built into the step it becomes. */
    const card = (step: NdmspcTutorial["steps"][number]) =>
      toolTourSteps(
        [
          {
            name: "ngnt_spectra",
            description: "",
            inputSchema: {},
            tutorials: [{ name: "The NGNT workflow", description: "", steps: [step] }],
          },
        ],
        "ngnt_spectra",
      )[0]!;

    // A pad is addressed the way a field is: the card points at the pad's own element, and reads as the
    // pad rather than as the pane it sits in — beside it, as the pads pane's own card is.
    expect(card({ show: "pad:pad3" })).toMatchObject({
      target: "pad:pad3",
      title: "Pad 3",
      placement: "left",
    });
    // The settings of the step in hand, for a form that says something above its fields.
    expect(card({ show: "stepForm" })).toMatchObject({
      target: "step-form",
      title: "The settings",
    });
    // A schema key reads as the form labels it, camel hump and all.
    expect(card({ show: "field:mappingPad" })).toMatchObject({
      target: "field:mappingPad",
      title: "Mapping pad",
    });
    expect(card({ show: "field:binningName" })).toMatchObject({ title: "Binning name" });
    // A single-word key is untouched.
    expect(card({ show: "field:file" })).toMatchObject({ title: "File" });
  });
});

describe("the tree of the tours a group offers", () => {
  const tour = (
    name: string,
    action: string,
    tutorials: NonNullable<NdmspcMcpTool["tutorials"]>,
    dependsOn: string[] = [],
  ): NdmspcMcpTool => ({ name, description: "", inputSchema: {}, action, dependsOn, tutorials });

  /** One tour, as a tool declares it: a name, an optional place, and a step. */
  const one = (name: string, order?: number): NdmspcTutorial => ({
    name,
    description: "",
    ...(order === undefined ? {} : { order }),
    steps: [{ show: "pads" }],
  });

  it("nests a tour under the tours of the tool it depends on", () => {
    const open = tour("browser_open", "ndmspc/browser/open", [one("Browse a ROOT file")]);
    const browse = tour(
      "browser_browse",
      "ndmspc/browser/browse",
      [one("Project a THnSparse")],
      ["ndmspc/browser/open"],
    );

    // browse dependsOn open, so its tour is the child; the walk is parents first, whatever the order.
    expect(
      tourTree([browse, open]).map((entry) => [entry.tool.name, entry.index, entry.depth]),
    ).toEqual([
      ["browser_open", 0, 0],
      ["browser_browse", 0, 1],
    ]);
  });

  it("lists the tours one tool declares in the order they name", () => {
    // A tool may offer more than one — the browsing tour, then the projecting one — and each is its own
    // entry, told apart by its place in the tool's list.
    const browse = tour("browser_browse", "ndmspc/browser/browse", [
      one("Browse the tree", 1),
      one("Project a THnSparse", 2),
    ]);

    expect(tourTree([browse]).map((entry) => [entry.tutorial.name, entry.index])).toEqual([
      ["Browse the tree", 0],
      ["Project a THnSparse", 1],
    ]);
  });

  it("keeps the tools' order between tools that name no place, and drops what has no tour", () => {
    const first = tour("browser_a", "ndmspc/browser/a", [one("A")]);
    const second = tour("browser_b", "ndmspc/browser/b", [one("B")]);
    const none: NdmspcMcpTool = { name: "browser_c", description: "", inputSchema: {} };

    expect(tourTree([first, none, second]).map((entry) => entry.tool.name)).toEqual([
      "browser_a",
      "browser_b",
    ]);
  });
});
