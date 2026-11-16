import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcCombinationNode } from "../room/types";
import { stackOf } from "./stack";

/**
 * The ml tool's shapes, as it declares them: its own group, its own chain. `export` hangs off
 * `subscribe`, never off anything in another group.
 */
const tools: NdmspcMcpTool[] = [
  {
    name: "ndmspc_ngnt_open",
    description: "",
    action: "ndmspc/ngnt/open",
    inputSchema: { properties: { file: { type: "string", default: "a.root" } } },
  },
  {
    name: "ndmspc_ngnt_reshape",
    description: "",
    action: "ndmspc/ngnt/reshape",
    dependsOn: ["ndmspc/ngnt/open"],
    inputSchema: { properties: { levels: { type: "array" } } },
  },
  {
    name: "ndmspc_ml_open",
    description: "",
    action: "ndmspc/ml/open",
    inputSchema: { properties: { url: { type: "string" } } },
  },
  {
    name: "ndmspc_ml_subscribe",
    description: "",
    action: "ndmspc/ml/subscribe",
    dependsOn: ["ndmspc/ml/open"],
    inputSchema: { properties: {} },
  },
  {
    name: "ndmspc_ml_export",
    description: "",
    action: "ndmspc/ml/export",
    dependsOn: ["ndmspc/ml/subscribe"],
    inputSchema: { properties: { out: { type: "string" } } },
  },
];

const node = (
  id: string,
  action: string,
  children: NdmspcCombinationNode[] = [],
): NdmspcCombinationNode => ({ id, action, label: id, children, params: {} });

describe("a branch never shows another group's step", () => {
  it("does not render an ml draft left on an ngnt branch", () => {
    // An ngnt branch, and a draft saved at depth 2 whose action belongs to the ML group. Drafts live per
    // session, and a session outlives the group it was made in (switching tools keeps it), so this is
    // what an ML save left behind looked like from the ngnt pane: "NDMSPC/ML/EXPORT — SAVED" hanging
    // under a reshape its tools cannot describe.
    const roots = [node("i1", "ndmspc/ngnt/open", [node("i2", "ndmspc/ngnt/reshape")])];

    const elements = stackOf({
      roots,
      path: ["i1", "i2"],
      tools,
      workspace: null,
      readOnly: false,
      showNext: true,
      saved: { 2: { action: "ndmspc/ml/export", values: {} } },
    });

    expect(elements.map((one) => one.action)).toEqual(["ndmspc/ngnt/open", "ndmspc/ngnt/reshape"]);
  });

  it("still renders a draft of the branch's own group", () => {
    // The rule is about the group, not about saving: an ngnt step saved at this level is still shown.
    const roots = [node("i1", "ndmspc/ngnt/open", [node("i2", "ndmspc/ngnt/reshape")])];

    const elements = stackOf({
      roots,
      path: ["i1", "i2"],
      tools,
      workspace: null,
      readOnly: false,
      showNext: true,
      saved: { 2: { action: "ndmspc/ngnt/reshape", values: {} } },
    });

    const last = elements[elements.length - 1];
    expect(last.action).toBe("ndmspc/ngnt/reshape");
    expect(last.draft).toBe(true);
  });

  it("does not offer another group's tool as the next step", () => {
    // Nothing saved: the level below a reshape may only be a step of the ngnt group. `ml/export` belongs
    // to the ml chain, so it is not a candidate here even though it is a tool the room has.
    const roots = [node("i1", "ndmspc/ngnt/open", [node("i2", "ndmspc/ngnt/reshape")])];

    const elements = stackOf({
      roots,
      path: ["i1", "i2"],
      tools,
      workspace: null,
      readOnly: false,
      showNext: true,
    });

    expect(elements.map((one) => one.action)).not.toContain("ndmspc/ml/export");
  });
});
