/**
 * A badge does not *run* the action it carries: it opens that step in the tool the action belongs to —
 * the pane is lent a fresh form for it (seeded with the action's own arguments) and the room switches to
 * that tool's group, so the switch is shared and the user presses Save & Run there.
 */
import { afterEach, describe, expect, it } from "vitest";

import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import { onClearPadsView } from "../viewport/padsView";
import { offerStepOf, openRequestOf, openToolStep, runOfferOf } from "./openToolStep";
import { getCombinationState, resetCombinationState } from "./state";

describe("openRequestOf", () => {
  it("reads the step a reply asks the client to open", () => {
    expect(
      openRequestOf({
        result: "success",
        open: { action: "ndmspc/ngnt/open", params: { file: "f.root" } },
      }),
    ).toEqual({ action: "ndmspc/ngnt/open", params: { file: "f.root" } });
  });

  it("reads the label and the file a **proposed** step carries", () => {
    // A run that offers its step rather than taking it says what the step reads as and what it wrote,
    // which is what the notice is made of.
    expect(
      openRequestOf({
        result: "success",
        open: {
          action: "ndmspc/ngnt/open",
          params: { file: "/tmp/h_ngnt.root" },
          file: "/tmp/h_ngnt.root",
          what: "Import finished",
          label: "Open in NGNT explorer",
        },
      }),
    ).toEqual({
      action: "ndmspc/ngnt/open",
      params: { file: "/tmp/h_ngnt.root" },
      file: "/tmp/h_ngnt.root",
      what: "Import finished",
      label: "Open in NGNT explorer",
    });
    // An empty one is not a label, and neither is a file that is not a string.
    expect(openRequestOf({ open: { action: "a", label: "", file: 7 } })).toEqual({ action: "a" });
  });

  it("is null when the reply names no step, or names one badly", () => {
    expect(openRequestOf({ result: "success" })).toBeNull();
    expect(openRequestOf(null)).toBeNull();
    expect(openRequestOf("nope")).toBeNull();
    expect(openRequestOf({ open: 7 })).toBeNull();
    expect(openRequestOf({ open: { action: "" } })).toBeNull();
    // A step with no arguments is still a step.
    expect(openRequestOf({ open: { action: "ndmspc/ngnt/open" } })).toEqual({
      action: "ndmspc/ngnt/open",
    });
  });
});

describe("runOfferOf", () => {
  it("is the offer a **labelled** step makes, with the file and the run's own words", () => {
    expect(
      runOfferOf(
        {
          open: {
            action: "ndmspc/ngnt/open",
            params: { file: "/tmp/h_ngnt.root" },
            file: "/tmp/h_ngnt.root",
            what: "Import finished",
            label: "Open in NGNT explorer",
          },
        },
        "rbrowser/import finished",
      ),
    ).toEqual({
      what: "Import finished",
      file: "/tmp/h_ngnt.root",
      open: {
        action: "ndmspc/ngnt/open",
        params: { file: "/tmp/h_ngnt.root" },
        file: "/tmp/h_ngnt.root",
        what: "Import finished",
        label: "Open in NGNT explorer",
      },
    });
  });

  it("falls back to the tool's own words, and offers nothing for an unlabelled step", () => {
    expect(runOfferOf({ open: { action: "ndmspc/ngnt/open" } }, "map finished")).toBeNull();
    expect(
      runOfferOf({ open: { action: "ndmspc/ngnt/open", label: "Open it" } }, "map finished"),
    ).toEqual({
      what: "map finished",
      open: { action: "ndmspc/ngnt/open", label: "Open it" },
    });
    expect(runOfferOf({ result: "success" }, "map finished")).toBeNull();
  });

  it("takes the step as the action `openToolStep` opens", () => {
    const offer = runOfferOf(
      { open: { action: "ndmspc/ngnt/open", params: { file: "f.root" }, label: "Open" } },
      "open finished",
    );
    expect(offer).not.toBeNull();
    expect(offerStepOf(offer!)).toEqual({
      type: "http",
      method: "POST",
      path: "ndmspc/ngnt/open",
      payload: { file: "f.root" },
    });
  });
});

describe("openToolStep", () => {
  afterEach(() => resetCombinationState());

  it("lends the pane the step, with the action's payload, and switches the room's group", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const session = {
      getState: () => ({
        tools: [{ name: "ndmspc_group", description: "", inputSchema: {}, control: "group" }],
      }),
      invoke: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args });
      },
    } as unknown as NdmspcRoomSession;

    await openToolStep(session, {
      type: "http",
      method: "POST",
      path: "ndmspc/ngnt/open",
      payload: { file: "f.root" },
      root: true,
    });

    // The pane is lent the step, in the group it belongs to, with the action's arguments as its values —
    // and it lets go once the step has run (`once`).
    expect(getCombinationState().focus).toEqual({
      group: "ndmspc/ngnt",
      session: "",
      action: "ndmspc/ngnt/open",
      once: true,
      params: { file: "f.root" },
    });
    // And the room is told, so every view follows rather than only this browser.
    expect(calls).toEqual([
      { name: "ndmspc_group", args: { method: "PATCH", group: "ndmspc/ngnt" } },
    ]);
  });

  it("leaves the group alone when the action names none", async () => {
    const calls: unknown[] = [];
    const session = {
      getState: () => ({ tools: [] }),
      invoke: async (...args: unknown[]) => {
        calls.push(args);
      },
    } as unknown as NdmspcRoomSession;

    await openToolStep(session, { type: "http", method: "POST", path: "open", payload: {} });

    expect(getCombinationState().focus).toEqual({
      group: "",
      session: "",
      action: "open",
      once: true,
      params: {},
    });
    expect(calls).toEqual([]);
  });

  it("empties the pads when the step it opens starts a combination", async () => {
    // "Open in NGNT explorer" begins a new combination: the pads must go blank with the click, not only
    // once the offered step is run — what is on them belongs to the combination it is leaving.
    const cleared: string[] = [];
    const off = onClearPadsView((session) => cleared.push(session));
    const session = {
      getState: () => ({
        phase: "ready",
        tools: [
          {
            name: "ndmspc_ngnt_open",
            description: "",
            inputSchema: {},
            action: "ndmspc/ngnt/open",
          },
          {
            name: "ndmspc_ngnt_reshape",
            description: "",
            inputSchema: {},
            action: "ndmspc/ngnt/reshape",
            dependsOn: ["ndmspc/ngnt/open"],
          },
        ],
      }),
      invoke: async () => {},
    } as unknown as NdmspcRoomSession;

    await openToolStep(session, {
      type: "http",
      method: "POST",
      path: "ndmspc/ngnt/open",
      payload: { file: "f.root" },
    });

    // No session named: the new combination may be another group's, whose own drawings must not come back.
    expect(cleared).toEqual([""]);
    off();
  });

  it("leaves the pads alone when the step it opens sits inside a combination", async () => {
    const cleared: string[] = [];
    const off = onClearPadsView((session) => cleared.push(session));
    const session = {
      getState: () => ({
        phase: "ready",
        tools: [
          {
            name: "ndmspc_ngnt_open",
            description: "",
            inputSchema: {},
            action: "ndmspc/ngnt/open",
          },
          {
            name: "ndmspc_ngnt_reshape",
            description: "",
            inputSchema: {},
            action: "ndmspc/ngnt/reshape",
            dependsOn: ["ndmspc/ngnt/open"],
          },
        ],
      }),
      invoke: async () => {},
    } as unknown as NdmspcRoomSession;

    await openToolStep(session, {
      type: "http",
      method: "POST",
      path: "ndmspc/ngnt/reshape",
      payload: {},
    });

    expect(cleared).toEqual([]);
    off();
  });
});
