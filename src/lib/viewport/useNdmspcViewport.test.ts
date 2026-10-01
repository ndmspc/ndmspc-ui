/**
 * The default way a click is carried out: what the UI sends, and — just as important — what it does
 * *not* do. A click's args go out as the renderer reported them; which of them mean what is the tool's
 * business, so nothing is translated, renamed or lifted on the way.
 */
import { describe, expect, it } from "vitest";

import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import type { NdmspcRenderAction } from "./types";
import { sessionDispatcher } from "./useNdmspcViewport";

/** A session that records what it was asked to invoke. */
function recordingSession() {
  const sent: Array<{ tool: string; options: Record<string, unknown> }> = [];
  const session = {
    invoke: (tool: string, options: Record<string, unknown> = {}) => {
      sent.push({ tool, options });
      return Promise.resolve({ payload: {}, contentType: "application/json" });
    },
  } as unknown as NdmspcRoomSession;
  return { session, sent };
}

const click: NdmspcRenderAction = {
  type: "http",
  method: "PATCH",
  path: "a-tool/drill",
  contentType: "application/json",
  payload: { point: [], level: 1 },
};

describe("a click's action over a session", () => {
  it("goes out as the tool the path names, with the verb beside the payload", () => {
    const { session, sent } = recordingSession();
    sessionDispatcher(session)(click, { bin: 6, cont: 12, x: 1.5 });

    expect(sent[0]?.tool).toBe("a-tool_drill");
    expect([
      sent[0]?.options["method"],
      sent[0]?.options["point"],
      sent[0]?.options["level"],
    ]).toEqual(["PATCH", [], 1]);
  });

  it("carries the args exactly as the renderer reported them", () => {
    const { session, sent } = recordingSession();
    sessionDispatcher(session)(click, { bin: 6, cont: 12, x: 1.5 });
    expect(sent[0]?.options["args"]).toEqual({ bin: 6, cont: 12, x: 1.5 });
  });

  it("leaves everything a tool reads out of `args` alone", () => {
    const { session, sent } = recordingSession();
    sessionDispatcher(session)(click, { bin: 6, cont: 12, x: 1.5 });
    // Nothing is lifted to the payload's own level: what a handler derives is its own business.
    expect(sent[0]?.options).toEqual({
      method: "PATCH",
      point: [],
      level: 1,
      args: { bin: 6, cont: 12, x: 1.5 },
    });
  });

  it("drops the clicked object, which only the renderer wanted", () => {
    const { session, sent } = recordingSession();
    sessionDispatcher(session)(click, {
      bin: 6,
      cont: 12,
      obj: { _typename: "TH1D", fName: "h", fArray: [0, 1, 2] },
    });
    expect(sent[0]?.options["args"]).toEqual({ bin: 6, cont: 12 });
  });

  it("sends an action with no args as its payload alone", () => {
    const { session, sent } = recordingSession();
    sessionDispatcher(session)({
      type: "http",
      method: "POST",
      path: "a-tool/point",
      payload: { entry: 3 },
    });
    expect(sent[0]?.options).toEqual({ method: "POST", entry: 3 });
  });
});
