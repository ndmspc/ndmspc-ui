import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import { controlToolName } from "./control";

/** A tool as the room publishes it, with only what a case is about spelled out. */
function tool(over: Partial<NdmspcMcpTool> & { name: string }): NdmspcMcpTool {
  return { description: "", inputSchema: { type: "object", properties: {} }, ...over };
}

describe("a platform control tool", () => {
  it("is found by the role it declares, not by its name", () => {
    const tools = [
      tool({ name: "ndmspc_session", control: "session" }),
      tool({ name: "ndmspc_macro", control: "macro" }),
    ];
    expect(controlToolName(tools, "macro")).toBe("ndmspc_macro");
    expect(controlToolName(tools, "session")).toBe("ndmspc_session");
  });

  it("falls back on the role's own name when no tool declares it", () => {
    // A room running an older image publishes no roles: the role's name is what those rooms called it.
    expect(controlToolName([tool({ name: "ndmspc_ngnt_open" })], "macro")).toBe("macro");
    expect(controlToolName([], "session")).toBe("session");
  });

  it("takes the tool that declares the role over one that is merely named after it", () => {
    const tools = [tool({ name: "macro" }), tool({ name: "ndmspc_macro", control: "macro" })];
    expect(controlToolName(tools, "macro")).toBe("ndmspc_macro");
  });
});
