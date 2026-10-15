import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import { hasMacroTool, macroOf } from "./macro";

/** A tool as the room publishes it, with only what a case is about spelled out. */
function tool(over: Partial<NdmspcMcpTool> & { name: string }): NdmspcMcpTool {
  return { description: "", inputSchema: { type: "object", properties: {} }, ...over };
}

describe("the macro a room's reply carries", () => {
  it("is read out of the handler's own envelope", () => {
    // What a websocket call resolves with: the whole `out` the route answered, so the macro sits under
    // `payload` — reading it one level up is what made a room that answered perfectly look empty.
    const reply = {
      result: "success",
      payload: { name: "ndmspc_ngnt_1.C", macro: "void ndmspc_ngnt_1()\n{\n}\n" },
    };

    expect(macroOf(reply)).toEqual({
      name: "ndmspc_ngnt_1.C",
      text: "void ndmspc_ngnt_1()\n{\n}\n",
      reason: "",
    });
  });

  it("falls back on a file name when the room names none", () => {
    expect(macroOf({ result: "success", payload: { macro: "void x() {}" } })).toEqual({
      name: "combination.C",
      text: "void x() {}",
      reason: "",
    });
  });

  it("carries the room's own reason when it refused", () => {
    // A node action refused, and a bare refusal: both are the room's words, not ours.
    expect(
      macroOf({
        result: "failure",
        code: "invalid_combination",
        error: "not a step of this room: 'i9'",
      }).reason,
    ).toBe("not a step of this room: 'i9'");
    expect(macroOf({ error: "Unsupported action" }).reason).toBe("Unsupported action");
    expect(macroOf({ result: "failure", code: "read_only" }).reason).toBe("read_only");
  });

  it("says so plainly when the room answered and there is no macro", () => {
    for (const reply of [{ result: "success" }, { result: "success", payload: {} }, undefined]) {
      expect(macroOf(reply)).toEqual({
        name: "",
        text: "",
        reason: "The room wrote no macro for this combination.",
      });
    }
  });

  it("is not mistaken for a macro when the payload is not the one it expects", () => {
    // A tool's own payload that happens to carry a `macro` outside the envelope is not this answer.
    expect(macroOf({ macro: "void x() {}" }).reason).toBe(
      "The room wrote no macro for this combination.",
    );
    expect(macroOf({ payload: { macro: 42 } }).reason).toBe(
      "The room wrote no macro for this combination.",
    );
  });
});

describe("whether a room can write a macro at all", () => {
  it("follows the role the room's own tool declares", () => {
    expect(hasMacroTool([tool({ name: "ndmspc_ngnt_open" })])).toBe(false);
    expect(hasMacroTool([tool({ name: "ndmspc_macro", control: "macro" })])).toBe(true);
    expect(hasMacroTool([])).toBe(false);
  });

  it("is not fooled by a tool that is merely named after it", () => {
    // An older image has no such tool, and a tool called `macro` would be a route the room does not serve.
    expect(hasMacroTool([tool({ name: "macro" })])).toBe(false);
  });
});
