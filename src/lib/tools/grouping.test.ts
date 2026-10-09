import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import { groupTools } from "./grouping";

/** A tool as the room publishes it, with only what a case is about spelled out. */
function tool(over: Partial<NdmspcMcpTool> & { name: string }): NdmspcMcpTool {
  return { description: "", inputSchema: { type: "object", properties: {} }, ...over };
}

describe("tool grouping", () => {
  it("groups by the group the room published, not by the name's spelling", () => {
    const groups = groupTools([
      tool({ name: "ndmspc_browser_open", group: "ndmspc/browser", action: "ndmspc/browser/open" }),
    ]);
    expect(groups.map((group) => group.name)).toEqual(["ndmspc/browser"]);
    expect(groups[0]!.tools.map((entry) => entry.action)).toEqual(["open"]);
  });

  it("leaves a tool the room does not offer out of the listing", () => {
    const groups = groupTools([
      tool({ name: "ndmspc_browser_open", group: "ndmspc/browser" }),
      tool({ name: "ndmspc_state", group: "ndmspc", explorer: false }),
    ]);
    expect(groups.map((group) => group.name)).toEqual(["ndmspc/browser"]);
  });

  it("drops a group whose every tool is not offered", () => {
    expect(groupTools([tool({ name: "ndmspc_health", group: "ndmspc", explorer: false })])).toEqual(
      [],
    );
  });

  it("offers a tool that says nothing about being offered", () => {
    const groups = groupTools([tool({ name: "ndmspc_ngnt_open", group: "ndmspc/ngnt" })]);
    expect(groups.map((group) => group.name)).toEqual(["ndmspc/ngnt"]);
    expect(groups[0]!.tools.map((entry) => entry.action)).toEqual(["open"]);
  });
});
