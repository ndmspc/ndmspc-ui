import { describe, expect, it, vi } from "vitest";

import { NdmspcRoomService } from "./NdmspcRoomService";

/** What the router answers one tool call with. */
type Answer =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; code: string; error: string };

/** An accepted call, with the payload it answers. */
function success(payload: Record<string, unknown> = {}): Answer {
  return { ok: true, payload };
}

/** A refused call, with the router's own code and reason. */
function refusal(code: string, error: string): Answer {
  return { ok: false, code, error };
}

/**
 * A service whose router answers each tool from `respond`, recording the calls it received - the same
 * stub as `NdmspcRoomClient.test.ts`, one envelope further up, so what a batch sends can be read.
 */
function serviceAnswering(
  respond: (name: string, args: Record<string, unknown>) => Answer,
  listPayload: Record<string, unknown> = { rooms: [], ttl: 0 },
): {
  calls: { name: string; args: Record<string, unknown> }[];
  service: NdmspcRoomService;
} {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const href = String(url);
    // The list is a plain GET on the router's own action (see NdmspcRoomClient.list): it answers
    // the handler envelope directly, with no MCP handshake.
    if (href.endsWith("/api/ndmspc/room/list")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ result: "success", payload: listPayload }),
      };
    }
    // The mutating room actions are plain POSTs on the same `/api` routes (see requestPayload),
    // named here the way the MCP tool calls were so the tests read the same.
    const action = href.match(/\/api\/ndmspc\/room\/([a-z]+)$/);
    if (action !== null && (init.method ?? "GET") === "POST") {
      const name = `ndmspc_room_${action[1]}`;
      const args = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ name, args });
      const answer = respond(name, args);
      const handler = answer.ok
        ? { result: "success", payload: answer.payload }
        : { result: "failure", code: answer.code, error: answer.error };
      return { ok: true, status: 200, json: async () => handler };
    }
    const request = JSON.parse(String(init.body)) as {
      method: string;
      params: Record<string, unknown>;
    };
    const name = request.method === "tools/call" ? String(request.params["name"]) : request.method;
    const args = (request.params["arguments"] ?? {}) as Record<string, unknown>;
    let answer: Answer;
    if (request.method !== "tools/call") {
      // The MCP handshake, which every first call performs.
      answer = success();
    } else if (name === "ndmspc_room_list") {
      // What `run` reads back when it is done; not one of the calls under test.
      answer = success(listPayload);
    } else {
      calls.push({ name, args });
      answer = respond(name, args);
    }
    const handler = answer.ok
      ? { result: "success", payload: answer.payload }
      : { result: "failure", code: answer.code, error: answer.error };
    // The router answers a tool with an MCP envelope whose content carries its own handler envelope as
    // JSON - which is what the client unwraps.
    const result = { content: [{ type: "text", text: JSON.stringify(handler) }] };
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  }) as unknown as typeof fetch;
  const service = new NdmspcRoomService({ baseUrl: "http://router", refreshSeconds: 0, fetchImpl });
  return { calls, service };
}

describe("NdmspcRoomService list visibility", () => {
  it("shows every room on the first load when the router says the viewer is an admin", async () => {
    const { service } = serviceAnswering(() => success(), {
      admin: true,
      rooms: [
        { room: "alice-one", owner: "alice" },
        { room: "bob-one", owner: "bob" },
      ],
      ttl: 0,
    });
    service.setViewer({ owner: "alice", admin: false });

    await service.refresh();

    expect(service.getState().rooms.map((room) => room.room)).toEqual(["alice-one", "bob-one"]);
    expect(service.getState().admin).toBe(true);
  });
});

describe("NdmspcRoomService push source", () => {
  /** The service's push handler, called the way its socket calls it. */
  function push(service: NdmspcRoomService, payload: Record<string, unknown>): void {
    const target = service as unknown as {
      applyPushed: (envelope: unknown) => void;
    };
    target.applyPushed({ result: "success", payload });
  }

  it("keeps a room active when a stale push still calls it pending", async () => {
    const { service } = serviceAnswering(() => success(), {
      instance: "router-new",
      rooms: [{ room: "one", state: "ready", ready: true, active: true, replicas: 1 }],
      ttl: 60,
    });
    await service.refresh();

    // The push's live snapshot can be a tick older than the poll that saw the pod; it must not
    // downgrade the row to waiting.
    push(service, {
      instance: "router-new",
      rooms: [{ room: "one", state: "pending", active: false, replicas: 0 }],
      ttl: 60,
    });
    expect(service.getState().rooms[0]?.active).toBe(true);
    expect(service.getState().rooms[0]?.state).toBe("pending");
  });

  it("ignores a push from a router other than the one the polls reach", async () => {
    const { service } = serviceAnswering(() => success(), {
      instance: "router-new",
      rooms: [{ room: "one", state: "ready", ready: true }],
      ttl: 60,
    });
    await service.refresh();

    // A socket left on the router the rollout replaced still calls the room pending. Applying it
    // would make the row flip between the poll's ready and the push's pending at every tick.
    push(service, {
      instance: "router-old",
      rooms: [{ room: "one", state: "pending" }],
      ttl: 60,
    });
    expect(service.getState().rooms.map((room) => room.room)).toEqual(["one"]);
    expect(service.getState().rooms[0]?.state).toBe("ready");

    // The router the polls reach is still heard: its pushes are the live view.
    push(service, {
      instance: "router-new",
      rooms: [{ room: "two", state: "ready", ready: true }],
      ttl: 60,
    });
    expect(service.getState().rooms.map((room) => room.room)).toEqual(["two"]);
  });
});

describe("NdmspcRoomService.applyMany", () => {
  it("resizes and rolls every room, one at a time, in the order it was given", async () => {
    const { calls, service } = serviceAnswering(() => success());

    const report = await service.applyMany(["alice-one", "alice-two"], {
      profile: "large",
      tag: "v2",
    });

    expect(report).toEqual({ applied: ["alice-one", "alice-two"], skipped: [], failed: [] });
    // The size first, then the image: a room given both has to come out on both.
    expect(calls.map((call) => call.name)).toEqual([
      "ndmspc_room_open",
      "ndmspc_room_upgrade",
      "ndmspc_room_open",
      "ndmspc_room_upgrade",
    ]);
    expect(calls[0]?.args).toMatchObject({ room: "alice-one", profile: "large" });
    expect(calls[1]?.args).toMatchObject({ room: "alice-one", tag: "v2" });
    expect(calls[2]?.args).toMatchObject({ room: "alice-two", profile: "large" });
  });

  it("leaves a room somebody is in alone, and changes the rest", async () => {
    // The router refuses a room somebody is in unless force was asked for. That is not a failure: it is
    // the room that woke between the choice being made and the batch reaching it.
    const { calls, service } = serviceAnswering((name, args) =>
      name === "ndmspc_room_upgrade" && args["room"] === "busy"
        ? refusal("in_use", "room 'busy' is in use; pass force=true to replace its revision")
        : success(),
    );

    const report = await service.applyMany(["busy", "free"], { tag: "v2" });

    expect(report.applied).toEqual(["free"]);
    expect(report.skipped).toEqual(["busy"]);
    expect(report.failed).toEqual([]);
    // The room that was left alone did not stop the one after it.
    expect(calls.map((call) => call.args["room"])).toEqual(["busy", "free"]);
  });

  it("reports a room that would not change, with the router's code, and carries on", async () => {
    const { calls, service } = serviceAnswering((name, args) =>
      name === "ndmspc_room_open" && args["room"] === "first"
        ? refusal("unknown_profile", "unknown profile 'none'")
        : success(),
    );

    const report = await service.applyMany(["first", "second"], { profile: "none" });

    expect(report.failed).toEqual([
      { room: "first", error: "unknown profile 'none'", code: "unknown_profile" },
    ]);
    expect(report.applied).toEqual(["second"]);
    // A room whose size would not change is not rolled either: the size comes first.
    expect(calls.filter((call) => call.name === "ndmspc_room_upgrade")).toHaveLength(0);
  });

  it("forwards force and the rooms' own answer about their image", async () => {
    const { calls, service } = serviceAnswering(() => success());

    await service.applyMany(["alice-one"], { tag: "v2", autoUpdate: false }, { force: true });

    expect(calls[0]?.args).toMatchObject({ tag: "v2", force: true, autoUpdate: false });
  });

  it("touches nothing when there is nothing to change, or no room to change", async () => {
    const { calls, service } = serviceAnswering(() => success());
    const nothing = { applied: [], skipped: [], failed: [] };

    expect(await service.applyMany([], { tag: "v2" })).toEqual(nothing);
    expect(await service.applyMany(["alice-one"], {})).toEqual(nothing);

    expect(calls).toHaveLength(0);
  });

  it("says which room it is on while the batch runs", async () => {
    const { service } = serviceAnswering(() => success());
    const labels: string[] = [];
    service.subscribe(() => labels.push(service.getState().busyLabel));

    await service.applyMany(["alice-one", "alice-two"], { tag: "v2" });

    expect(labels).toContain("updating alice-one (1 of 2)");
    expect(labels).toContain("updating alice-two (2 of 2)");
  });
});
