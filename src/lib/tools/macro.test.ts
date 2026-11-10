import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import { hasMacroTool, macroOf, withGuards } from "./macro";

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
      fileUrls: false,
    });
  });

  it("says whether a stored file in it could be named by URL", () => {
    // What the room reports when it can write the file both ways: the client offers the choice of form.
    expect(
      macroOf({
        result: "success",
        payload: { name: "ngnt_1.C", macro: "void ngnt_1() {}", fileUrls: true },
      }).fileUrls,
    ).toBe(true);
    // Anything but an explicit `true` means the choice would mean something the room cannot do.
    expect(
      macroOf({ result: "success", payload: { name: "ngnt_1.C", macro: "void ngnt_1() {}" } })
        .fileUrls,
    ).toBe(false);
    expect(
      macroOf({ result: "success", payload: { macro: "void x() {}", fileUrls: "yes" } }).fileUrls,
    ).toBe(false);
  });

  it("falls back on a file name when the room names none", () => {
    expect(macroOf({ result: "success", payload: { macro: "void x() {}" } })).toEqual({
      name: "combination.C",
      text: "void x() {}",
      reason: "",
      fileUrls: false,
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
        fileUrls: false,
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

describe("the guarded (full) view of a macro", () => {
  /** The macro the room writes for `ngnt 1`, as the Combinations pane receives it. */
  const macro = [
    "// ndmspc/ngnt 1: the room's active combination",
    "// Written read-only - nothing in the room was changed.",
    "",
    "#include <ndmspc/core/NGnNavigator.h>",
    "#include <ndmspc/core/NGnTree.h>",
    "",
    "void ndmspc_ngnt_1()",
    "{",
    '  auto * ngnt = Ndmspc::NGnTree::Open("sResults_ngnt.root");',
    '  auto * nav = ngnt->Reshape("default", {{0, 1}});',
    "  auto * projection = nav->GetNavigator({294})->GetProjection();",
    "}",
  ].join("\n");

  it("checks every pointer a step declares, and returns when one is missing", () => {
    const guarded = withGuards(macro);
    // One guard per declared pointer, each naming its own.
    expect(guarded.match(/if \(\w+ == nullptr\) \{/g)).toEqual([
      "if (ngnt == nullptr) {",
      "if (nav == nullptr) {",
      "if (projection == nullptr) {",
    ]);
    expect(guarded).toContain("  if (ngnt == nullptr) {");
    expect(guarded).toContain(
      '    NLogError("ngnt is nullptr: Ndmspc::NGnTree::Open(\\"sResults_ngnt.root\\")");',
    );
    expect(guarded).toContain("    return;");
    // The declaration itself is left exactly as the room wrote it.
    expect(guarded).toContain('  auto * ngnt = Ndmspc::NGnTree::Open("sResults_ngnt.root");');
  });

  it("brings the logger with it, once, after the includes already there", () => {
    const guarded = withGuards(macro);
    expect(guarded.match(/#include <ndmspc\/core\/NLogger\.h>/g)).toHaveLength(1);
    // After the macro's own includes, so the order the room chose is kept.
    const lines = guarded.split("\n");
    expect(lines[lines.indexOf("#include <ndmspc/core/NLogger.h>") + 1]).toBe("");
    expect(lines[lines.indexOf("#include <ndmspc/core/NLogger.h>") - 1]).toBe(
      "#include <ndmspc/core/NGnTree.h>",
    );
  });

  it("leaves a macro that declares no pointer exactly as it was", () => {
    const plain = 'void f()\n{\n  gSystem->Setenv("X", "1");\n}\n';
    expect(withGuards(plain)).toBe(plain);
    expect(withGuards("")).toBe("");
    // And it does not add the include when there is nothing to guard.
    expect(withGuards(plain)).not.toContain("NLogger.h");
  });

  it("touches no line that is not a pointer declaration", () => {
    const text = [
      "void f()",
      "{",
      "  // a comment mentioning auto * fake = nothing;",
      "  TH1 *h = (TH1 *) nullptr;",
      '  gSystem->Setenv("NDMSPC_LOG_RUN", "1");',
      "}",
    ].join("\n");
    // `TH1 *h` is not `auto *`: it is left alone rather than guessed at, and the comment is text.
    expect(withGuards(text)).toBe(text);
  });

  it("is idempotent: guarding a guarded macro changes nothing", () => {
    const guarded = withGuards(macro);
    expect(withGuards(guarded)).toBe(guarded);
  });

  it("works on the unnamed block a dialog previews", () => {
    // Those are `{ … }` scripts, which ROOT wraps in a function - `return;` is legal in them too.
    const block = ["{", "  auto * a = (TObject *) nullptr;", "  a->Draw();", "}"].join("\n");
    const guarded = withGuards(block);
    expect(guarded).toContain("if (a == nullptr) {");
    expect(guarded).toContain("return;");
    expect(guarded).toContain("  a->Draw();");
  });

  it("truncates a long expression rather than repeating it whole", () => {
    const long = `  auto * p = ${"x".repeat(200)};`;
    const guarded = withGuards(`void f()\n{\n${long}\n}\n`);
    const message = guarded.split("\n").find((line) => line.includes("NLogError"));
    expect(message).toBeDefined();
    expect(message!.length).toBeLessThan(140);
    expect(message).toContain("…");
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
