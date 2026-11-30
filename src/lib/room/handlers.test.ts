import { describe, expect, it } from "vitest";

import { defaultHandlers } from "./handlers";
import type { NdmspcHandlerContext, NdmspcWsFrame, NdmspcWsState } from "./types";

/** A state as a fresh client starts it. */
function makeState(): NdmspcWsState {
  return {
    phase: "ready",
    authEnabled: null,
    username: "",
    role: null,
    connected: true,
    reconnecting: false,
    reconnectExhausted: false,
    endpoint: "",
    lastHeartbeat: null,
    heartbeat: null,
    clients: null,
    clientList: [],
    clientHistory: [],
    combinations: null,
    dialog: null,
    workspaces: {},
    group: "",
    activeSession: "",
    sessions: [],
    sessionsKnown: false,
    selfId: null,
    serverStartedAt: null,
    error: null,
    messages: [],
  };
}

/** A handler context over a state the test can read back. */
function harness(): { ctx: NdmspcHandlerContext; state: () => NdmspcWsState } {
  let state = makeState();
  return {
    ctx: {
      get state() {
        return state;
      },
      patch: (patch) => {
        state = { ...state, ...patch };
      },
      log: () => {},
    },
    state: () => state,
  };
}

/** The `ngnt` handler (`defaultHandlers` owns it under the `message` name). */
const handler = defaultHandlers().find((one) => one.name === "message");
if (handler === undefined) throw new Error("the message handler is missing");

/** A `message` frame carrying one group's live workspace schemas. */
function frame(group: string, properties: Record<string, unknown>): NdmspcWsFrame {
  return {
    event: "message",
    requestId: null,
    contentType: "",
    payload: { workspace: { schema: { group, properties } } },
    raw: {},
  };
}

/** An `open` step schema whose `file` default is `file`. */
function openSchema(file: string): Record<string, unknown> {
  return { type: "object", properties: { file: { type: "string", default: file } } };
}

describe("the live workspace per group", () => {
  it("keeps each tool group's defaults apart, so one cannot open on the other's file", () => {
    const { ctx, state } = harness();

    handler.handle(frame("ngnt", { open: openSchema("ngnt.root") }), ctx);
    handler.handle(frame("browser", { open: openSchema("browser.root") }), ctx);

    // Both groups have an `open` step, and each keeps its own file: the browser does not inherit the
    // file ngnt opened.
    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("ngnt.root"));
    expect(state().workspaces["browser"]?.properties["open"]).toEqual(openSchema("browser.root"));
    // …and each says which group it is, so a reader like the Explorer's stack can refuse the other's.
    expect(state().workspaces["ngnt"]?.group).toBe("ngnt");
    expect(state().workspaces["browser"]?.group).toBe("browser");
  });

  it("leaves a group that has published nothing without the other's defaults", () => {
    const { ctx, state } = harness();

    handler.handle(frame("ngnt", { open: openSchema("ngnt.root") }), ctx);

    // A view showing the browser group reads `workspaces["browser"]`, which is absent, so its form
    // starts from the tool's own default instead of the file ngnt has open.
    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("ngnt.root"));
    expect(state().workspaces["browser"]).toBeUndefined();
  });

  it("merges a group's later frames into the schemas it already published", () => {
    const { ctx, state } = harness();

    handler.handle(frame("ngnt", { open: openSchema("first.root") }), ctx);
    handler.handle(frame("ngnt", { reshape: { type: "object" } }), ctx);

    // The second frame carries only `reshape`, so the `open` step it did not mention is kept …
    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("first.root"));
    expect(state().workspaces["ngnt"]?.properties["reshape"]).toEqual({ type: "object" });

    // … and a later `open` replaces the one it knows.
    handler.handle(frame("ngnt", { open: openSchema("second.root") }), ctx);
    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("second.root"));
  });

  it("reads the state a client is handed when it joins (event ngnt)", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "ngnt",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          combinations: {
            active: ["n1"],
            roots: [{ id: "n1", action: "ngnt/open", label: "open", children: [] }],
          },
          workspace: { schema: { group: "ngnt", properties: { open: openSchema("joined.root") } } },
          pads: { ngnt: [{ pad: "pad2", label: "Map" }] },
        },
      },
      ctx,
    );

    // The `ngnt` frame a client is sent on connect has the same shape as a live one, so it has to be
    // read too — otherwise a client that joins a room that already has work shows an empty tree and no
    // defaults.
    expect(state().combinations?.roots).toHaveLength(1);
    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("joined.root"));
  });

  it("keeps the per-group schemas apart when a client joins", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "ngnt",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          group: "browser",
          // The flat schema is one map labelled with a single group; the per-group map is what a group
          // reads, so the browser cannot take the analysis tool's file for its own default.
          workspace: {
            schema: { group: "browser", properties: { open: openSchema("ngnt.root") } },
          },
          workspaces: {
            ngnt: { open: openSchema("ngnt.root") },
            browser: { open: openSchema("browser.root") },
          },
        },
      },
      ctx,
    );

    expect(state().workspaces["ngnt"]?.properties["open"]).toEqual(openSchema("ngnt.root"));
    expect(state().workspaces["browser"]?.properties["open"]).toEqual(openSchema("browser.root"));
    expect(state().group).toBe("browser");
  });

  it("adopts the room's tool group, even from a frame that carries nothing else", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { group: "browser" },
      },
      ctx,
    );
    // The `group` action's broadcast carries only the group, so it must be read before the "nothing to
    // do" guard that drops frames with neither a tree nor a workspace — and every view then follows
    // the same tool.
    expect(state().group).toBe("browser");
  });
});

describe("the live workspace per session", () => {
  /** A `message` frame carrying the schemas of one session (one open file). */
  function sessionFrame(
    session: string,
    group: string,
    properties: Record<string, unknown>,
  ): NdmspcWsFrame {
    return {
      event: "message",
      requestId: null,
      contentType: "",
      raw: {},
      payload: { workspace: { schema: { session, group, properties } } },
    };
  }

  it("keeps two sessions of one tool apart, so neither opens on the other's file", () => {
    const { ctx, state } = harness();

    // Two browsers, each with its own file open: both publish the short key `open`.
    handler.handle(sessionFrame("i1", "browser", { open: openSchema("first.root") }), ctx);
    handler.handle(sessionFrame("i2", "browser", { open: openSchema("second.root") }), ctx);

    expect(state().workspaces["i1"]?.properties["open"]).toEqual(openSchema("first.root"));
    expect(state().workspaces["i2"]?.properties["open"]).toEqual(openSchema("second.root"));
  });

  it("takes a room's session from the session action, not from a drawing", () => {
    const { ctx, state } = harness();

    // A drawing names the session it drew *in* for the viewport's routing; reading it as the room's
    // choice would yank everyone onto that session.
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { pad: { pad: 0 }, session: "i2", group: "browser" },
      },
      ctx,
    );
    expect(state().activeSession).toBe("");

    // The `session` action's own broadcast is the word on the subject.
    handler.handle(
      { event: "message", requestId: null, contentType: "", raw: {}, payload: { session: "i2" } },
      ctx,
    );
    expect(state().activeSession).toBe("i2");
  });

  it("keeps each session's schemas apart when a client joins", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "ngnt",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          session: "i1",
          sessions: [
            { id: "i1", group: "browser", label: "first.root" },
            { id: "i2", group: "browser", label: "second.root" },
          ],
          sessionWorkspaces: {
            i1: { open: openSchema("first.root") },
            i2: { open: openSchema("second.root") },
          },
        },
      },
      ctx,
    );

    expect(state().activeSession).toBe("i1");
    expect(state().sessions.map((one) => one.id)).toEqual(["i1", "i2"]);
    expect(state().workspaces["i1"]?.properties["open"]).toEqual(openSchema("first.root"));
    expect(state().workspaces["i2"]?.properties["open"]).toEqual(openSchema("second.root"));
  });

  it("marks the session list known once the room reports it, even when it is empty", () => {
    const { ctx, state } = harness();
    // A frame with no list leaves the question open - a view must not read silence as "none".
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { group: "browser" },
      },
      ctx,
    );
    expect(state().sessionsKnown).toBe(false);

    // The join frame carries the list - an empty one is still the room saying it holds none.
    handler.handle(
      { event: "ngnt", requestId: null, contentType: "", raw: {}, payload: { sessions: [] } },
      ctx,
    );
    expect(state().sessionsKnown).toBe(true);
    expect(state().sessions).toEqual([]);
  });

  it("drops a cleared session's schemas so the Inspector does not keep its open file", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "ngnt",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          session: "i1",
          sessions: [
            { id: "i1", group: "browser", label: "first.root" },
            { id: "i2", group: "browser", label: "second.root" },
          ],
          sessionWorkspaces: {
            i1: { open: openSchema("first.root") },
            i2: { open: openSchema("second.root") },
          },
        },
      },
      ctx,
    );
    expect(state().workspaces["i1"]).toBeDefined();

    // One session cleared: its schema goes, the other's stays.
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { sessions: [{ id: "i2", group: "browser", label: "second.root" }] },
      },
      ctx,
    );
    expect(state().workspaces["i1"]).toBeUndefined();
    expect(state().workspaces["i2"]?.properties["open"]).toEqual(openSchema("second.root"));
  });

  it("clears every workspace when the room is emptied, since a DELETE frame carries none", () => {
    const { ctx, state } = harness();
    handler.handle(sessionFrame("i1", "browser", { open: openSchema("first.root") }), ctx);
    expect(state().workspaces["i1"]).toBeDefined();

    // The light reset's broadcast: pads/tree/sessions, and no workspace (DELETE suppresses it).
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { sessions: [], session: "", combinations: { active: [], roots: [] } },
      },
      ctx,
    );
    expect(state().workspaces).toEqual({});
    expect(state().sessions).toEqual([]);
  });
});

describe("the dialog a tool opens", () => {
  /** A `message` frame carrying the dialog a tool asked the UI to open. */
  function dialogFrame(): NdmspcWsFrame {
    return {
      event: "message",
      requestId: null,
      contentType: "",
      raw: {},
      payload: {
        dialog: {
          title: "Project hns",
          schema: { type: "object", properties: { use0: { type: "boolean", default: true } } },
          action: {
            type: "http",
            method: "POST",
            path: "browser/project",
            payload: { key: "hns" },
          },
          options: { submit: "Project" },
        },
      },
    };
  }

  it("opens on a frame that carries only the dialog", () => {
    const { ctx, state } = harness();
    // A frame with neither a tree nor a workspace used to be dropped; a dialog-only frame must not be.
    handler.handle(dialogFrame(), ctx);
    expect(state().dialog?.title).toBe("Project hns");
    expect(state().dialog?.action.path).toBe("browser/project");
    expect(state().dialog?.action.payload).toEqual({ key: "hns" });
    expect(state().dialog?.options).toEqual({ submit: "Project" });
  });

  it("is left alone by a later frame that carries none", () => {
    const { ctx, state } = harness();
    handler.handle(dialogFrame(), ctx);
    handler.handle(frame("browser", { open: openSchema("browser.root") }), ctx);
    // The dialog is closed by its submit or cancel, not by whatever frame happens to arrive next.
    expect(state().dialog).not.toBeNull();
  });

  it("reads the action that rebuilds the form, and what the rebuilt form is", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          dialog: {
            schema: { type: "object" },
            action: { type: "http", method: "POST", path: "browser/project" },
            refresh: {
              type: "http",
              method: "POST",
              path: "browser/sparse",
              payload: { key: "hns" },
            },
            revision: "e094983c3fa1fab1",
            active: "Parameters",
          },
        },
      },
      ctx,
    );
    const dialog = state().dialog;
    expect(dialog?.refresh?.path).toBe("browser/sparse");
    expect(dialog?.refresh?.payload).toEqual({ key: "hns" });
    expect(dialog?.revision).toBe("e094983c3fa1fab1");
    expect(dialog?.active).toBe("Parameters");
  });

  it("reads the tabs it offers, each with its own form and submit", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: {
          dialog: {
            schema: { type: "object" },
            action: { type: "http", method: "POST", path: "browser/project" },
            tabs: [
              { label: "Project", action: { method: "POST", path: "browser/project" } },
              {
                label: "Import to NGnTree",
                schema: { type: "object", properties: { axes: { type: "array" } } },
                action: { method: "POST", path: "browser/import", payload: { key: "hns" } },
                submit: "Import",
              },
              { label: "" }, // a tab with no label is not a tab
            ],
          },
        },
      },
      ctx,
    );
    const tabs = state().dialog?.tabs;
    expect(tabs?.map((one) => one.label)).toEqual(["Project", "Import to NGnTree"]);
    expect(tabs?.[1]?.action?.path).toBe("browser/import");
    expect(tabs?.[1]?.action?.payload).toEqual({ key: "hns" });
    expect(tabs?.[1]?.submit).toBe("Import");
    // A tab that carries no form of its own falls back to the dialog's (the UI does that, so it is
    // simply absent here).
    expect(tabs?.[0]?.schema).toBeUndefined();
  });

  it("is ignored when the frame's dialog is malformed", () => {
    const { ctx, state } = harness();
    handler.handle(
      {
        event: "message",
        requestId: null,
        contentType: "",
        raw: {},
        payload: { dialog: { schema: { type: "object" } } },
      },
      ctx,
    );
    expect(state().dialog).toBeNull();
  });
});
