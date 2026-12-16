import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import type { NdmspcCombinationNode } from "../room/types";
import {
  actionOfTool,
  childTools,
  dispatchFieldAction,
  explorerTools,
  focusBranchOf,
  refreshStep,
  rootTools,
  withLiveDefaults,
} from "./actions";

describe("folding the live workspace into a tool's schema", () => {
  it("lets the live schema un-hide a field the tool declared hidden", () => {
    // A tool with a picker whose choices only exist after a step has run declares it `hidden`, so a form
    // built before that answer is not an empty box. The live schema is what says the choices are here —
    // and its `hidden: false` has to win, or the field would stay hidden for ever.
    const declared = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          hidden: true,
          items: { type: "string" },
        },
      },
    };
    const live = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          hidden: false,
          items: { type: "string", enum: ["A", "B"] },
        },
      },
    };

    expect(withLiveDefaults(declared, live)).toEqual({
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          hidden: false,
          items: { type: "string", enum: ["A", "B"] },
        },
      },
    });
  });

  it("brings the options a form needs, not only the default", () => {
    // A schema fetched before the action first ran: the select has nothing to offer.
    const declared = {
      properties: { binningName: { type: "string", format: "select", title: "Binning" } },
    };
    const live = {
      properties: {
        binningName: { type: "string", format: "select", enum: ["pt", "y"], default: "pt" },
      },
    };

    expect(withLiveDefaults(declared, live)).toEqual({
      properties: {
        binningName: {
          type: "string",
          format: "select",
          title: "Binning",
          enum: ["pt", "y"],
          default: "pt",
        },
      },
    });
  });

  it("takes the axes a levels field offers from the live schema", () => {
    // A tool declares its levels field at load time, before it can know the axes (or parameters) a step
    // will return — so its `axisLabels` is empty and the row editor draws no Multi / Names / IDs switch
    // and no choices. The live schema read the answer, so its axes are the ones to show.
    const declared = {
      properties: {
        projections: {
          type: "array",
          items: { type: "array", items: { type: "integer" } },
          axisLabels: [] as string[],
          axisNames: [] as string[],
          unique: false,
          order: "pick",
        },
      },
    };
    const live = {
      properties: {
        projections: {
          type: "array",
          items: { type: "array", items: { type: "integer" } },
          axisLabels: ["CPU_iowait", "Load1"],
          axisNames: ["CPU_iowait", "Load1"],
        },
      },
    };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      projections: {
        type: "array",
        items: { type: "array", items: { type: "integer" } },
        axisLabels: ["CPU_iowait", "Load1"],
        axisNames: ["CPU_iowait", "Load1"],
        unique: false,
        order: "pick",
      },
    });
  });

  it("keeps the tool's declared default over the live one", () => {
    // The tool starts a fresh form on its own file; the live schema's default is whatever was opened
    // last, and it must not win a field the tool gave a default to.
    const declared = {
      properties: {
        file: { type: "string", default: "root://eos.ndmspc.io//eos/ndmspc/examples/hsimple.root" },
      },
    };
    const live = {
      properties: { file: { type: "string", default: "https://root.cern/js/files/graph.root" } },
    };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      file: { type: "string", default: "root://eos.ndmspc.io//eos/ndmspc/examples/hsimple.root" },
    });
  });

  it("takes the live default when the tool declares none", () => {
    const declared = { properties: { file: { type: "string" } } };
    const live = { properties: { file: { type: "string", default: "graph.root" } } };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      file: { type: "string", default: "graph.root" },
    });
  });

  it("takes the live default over a stale one when the field says its default is data", () => {
    // A list a tool fills from what it collected grows while the form is open, and `tools/list` baked a
    // shorter copy in when it was listed. The live default is the room's answer, so it wins.
    const declared = {
      properties: { items: { type: "array", liveDefault: true, default: ["item_a"] } },
    };
    const live = {
      properties: { items: { type: "array", liveDefault: true, default: ["item_a", "item_b"] } },
    };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      items: { type: "array", liveDefault: true, default: ["item_a", "item_b"] },
    });
  });

  it("carries `items` for a multi-select, and leaves the declaration's own words alone", () => {
    const declared = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          description: "Parameters to draw spectra for (0 = all).",
        },
      },
    };
    const live = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          items: { type: "string", enum: ["phi"] },
        },
      },
    };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      parameters: {
        type: "array",
        format: "multiselect",
        description: "Parameters to draw spectra for (0 = all).",
        items: { type: "string", enum: ["phi"] },
      },
    });
  });

  it("leaves a property the declaration does not have untouched when the workspace says nothing", () => {
    const declared = { properties: { file: { type: "string" } } };
    expect(withLiveDefaults(declared, { properties: { reshape: { enum: ["a"] } } })).toEqual({
      properties: { file: { type: "string" }, reshape: { enum: ["a"] } },
    });
    expect(withLiveDefaults(undefined, { properties: {} })).toBeUndefined();
  });

  // The form's own `hint` (the reshape one lists the axes and their bins) is built from what the room
  // holds *now*, so it is the live schema's to say - the tool's copy is whatever it was when the tools
  // were last listed, which is once per connection.
  it("takes the form hint from the live schema, which is the one that knows", () => {
    const declared = { hint: "opened file", properties: { levels: { type: "array" } } };
    const live = { hint: "[0] mean: 5 bins \n[1] sigma: 6 bins \n", properties: {} };

    expect(withLiveDefaults(declared, live)).toEqual({
      hint: "[0] mean: 5 bins \n[1] sigma: 6 bins \n",
      properties: { levels: { type: "array" } },
    });
  });

  it("keeps the tool's own hint when the live schema carries none", () => {
    const declared = { hint: "the tool's words", properties: { levels: { type: "array" } } };

    expect(withLiveDefaults(declared, { properties: {} })?.["hint"]).toBe("the tool's words");
    expect(withLiveDefaults({ properties: {} }, { hint: 7 })?.hint).toBeUndefined();
  });
});

describe("actionOfTool", () => {
  it("prefers the room's published action key", () => {
    const tool: NdmspcMcpTool = {
      name: "ndmspc_ngnt_open",
      description: "",
      inputSchema: {},
      action: "ndmspc/ngnt/open",
    };
    expect(actionOfTool(tool)).toBe("ndmspc/ngnt/open");
  });

  it("reads the key back out of the name when the room publishes none", () => {
    const tool: NdmspcMcpTool = { name: "ngnt_reshape", description: "", inputSchema: {} };
    expect(actionOfTool(tool)).toBe("ngnt/reshape");
  });
});

describe("dispatchFieldAction", () => {
  /** A session that records what a click asks for; only `invoke` is used. */
  const recording = (calls: Array<{ name: string; args: Record<string, unknown> }>) =>
    ({
      invoke: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args });
      },
    }) as unknown as NdmspcRoomSession;

  it("attaches the combination the click was made in", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    await dispatchFieldAction(
      recording(calls),
      { type: "http", method: "POST", path: "ndmspc/rbrowser/draw", payload: { key: "hpx" } },
      ["i1"],
    );
    expect(calls).toEqual([
      { name: "ndmspc_rbrowser_draw", args: { method: "POST", key: "hpx", path: ["i1"] } },
    ]);
  });

  it("leaves it off a root action, which starts a combination of its own", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    await dispatchFieldAction(
      recording(calls),
      {
        type: "http",
        method: "POST",
        path: "ndmspc/ngnt/open",
        payload: { file: "f.root" },
        root: true,
      },
      ["i1"],
    );
    expect(calls).toEqual([{ name: "ndmspc_ngnt_open", args: { method: "POST", file: "f.root" } }]);
  });
});

describe("refreshStep", () => {
  it("PATCHes the step itself with the form's values", async () => {
    // A field marked `refresh` re-derives what the step draws. That updates the step in place rather than
    // adding one to the combination, so the request names the step - not the parent a new step attaches to.
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const session = {
      invoke: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args });
      },
    } as unknown as NdmspcRoomSession;

    await refreshStep(session, "ngnt_map", { content: "mean", fixedRange: true }, [
      "i1",
      "i2",
      "i3",
    ]);

    expect(calls).toEqual([
      {
        name: "ngnt_map",
        args: {
          method: "PATCH",
          content: "mean",
          fixedRange: true,
          path: ["i1", "i2", "i3"],
        },
      },
    ]);
  });
});

describe("focusBranchOf", () => {
  const tools: NdmspcMcpTool[] = [
    { name: "browser_open", description: "", inputSchema: {}, action: "browser/open" },
    {
      name: "browser_browse",
      description: "",
      inputSchema: {},
      action: "browser/browse",
      dependsOn: ["browser/open"],
    },
  ];
  const roots: NdmspcCombinationNode[] = [
    { id: "i1", action: "browser/open", label: "a.root", children: [] },
  ];

  it("puts a root action's form at the top", () => {
    expect(focusBranchOf("browser/open", ["i1"], roots, tools)).toEqual([]);
  });

  it("puts a dependent action's form below its prerequisite node", () => {
    expect(focusBranchOf("browser/browse", ["i1"], roots, tools)).toEqual(["i1"]);
  });

  it("has nowhere to attach when the session has no such prerequisite yet", () => {
    expect(focusBranchOf("browser/browse", [], roots, tools)).toEqual([]);
  });
});

describe("which groups take part in the combination tree", () => {
  const say: NdmspcMcpTool = {
    name: "hello_world_say",
    description: "",
    inputSchema: {},
    action: "hello/world/say",
    group: "hello/world",
  };

  it("leaves a lone action without root out of the tree", () => {
    expect(explorerTools([say])).toEqual([]);
    expect(rootTools([say])).toEqual([]);
  });

  it("takes a root action in, even with nothing depending on it", () => {
    const tools = [{ ...say, root: true }];
    expect(explorerTools(tools)).toEqual(tools);
    expect(rootTools(tools)).toEqual(tools);
  });

  it("offers the root first and what depends on it below", () => {
    const more: NdmspcMcpTool = {
      name: "hello_world_more",
      description: "",
      inputSchema: {},
      action: "hello/world/more",
      group: "hello/world",
      dependsOn: ["hello/world/say"],
    };
    const tools = [{ ...say, root: true }, more];
    expect(rootTools(tools).map(actionOfTool)).toEqual(["hello/world/say"]);
    expect(childTools(tools, "hello/world/say").map(actionOfTool)).toEqual(["hello/world/more"]);
  });
});
