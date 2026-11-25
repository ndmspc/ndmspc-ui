import { describe, expect, it, vi } from "vitest";

import { NdmspcRoomClient, statsSummaryFromPayload } from "./NdmspcRoomClient";

/** A client whose every request is answered with `body` over HTTP 200. */
function clientAnswering(body: unknown): NdmspcRoomClient {
  const fetchImpl = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => body,
  })) as unknown as typeof fetch;
  return new NdmspcRoomClient({ baseUrl: "http://router", fetchImpl });
}

describe("NdmspcRoomClient refusal handling", () => {
  it("reads the router's flat refusal and keeps its code", async () => {
    // What the router's own /api gate answers a user it does not allow in: a flat envelope, not an MCP
    // one. The code has to survive, or the app cannot tell this refusal from any other failure.
    const client = clientAnswering({
      result: "failure",
      code: "user_not_allowed",
      error: "Request access via email (martin.vala@cern.ch)",
    });

    await expect(client.list()).rejects.toMatchObject({
      name: "NdmspcRoomError",
      code: "user_not_allowed",
      message: "Request access via email (martin.vala@cern.ch)",
    });
  });

  it("still reads an OIDC error object", async () => {
    const client = clientAnswering({
      error: { code: "invalid_token", message: "Authentication failed" },
    });

    await expect(client.list()).rejects.toMatchObject({ code: "invalid_token" });
  });

  it("reports a genuinely unexpected body as such", async () => {
    const client = clientAnswering({ something: "else" });

    await expect(client.list()).rejects.toMatchObject({ code: "" });
  });
});

describe("NdmspcRoomClient.roomList", () => {
  it("reads the router's guest flag beside admin", () => {
    const client = clientAnswering({});
    const list = client.roomList({
      rooms: [],
      ttl: 0,
      admin: false,
      guest: true,
    });
    expect(list.guest).toBe(true);
    expect(list.admin).toBe(false);

    // Absent is "the router did not say", which is not the same as "no".
    expect(client.roomList({ rooms: [], ttl: 0 }).guest).toBeUndefined();
  });

  it("reads the waiting-for-terminating advisory", () => {
    const client = clientAnswering({});
    const list = client.roomList({
      rooms: [{ room: "one", wakeable: false, wakeWaiting: true }],
      ttl: 0,
    });
    expect(list.rooms[0]?.wakeWaiting).toBe(true);
    // Absent is "the router did not say", not "no".
    expect(
      client.roomList({ rooms: [{ room: "one" }], ttl: 0 }).rooms[0]?.wakeWaiting,
    ).toBeUndefined();
  });

  it("reads the router process that answered", () => {
    const client = clientAnswering({});

    expect(client.roomList({ rooms: [], ttl: 0, instance: "router-a" }).instance).toBe("router-a");
    // An older router that does not name itself leaves the guard off.
    expect(client.roomList({ rooms: [], ttl: 0 }).instance).toBeUndefined();
  });
});

/**
 * A client whose tool calls are answered from `respond`, recording what was sent. The handshake is
 * answered empty, as the real router's is.
 */
function clientRecording(
  respond: (name: string, args: Record<string, unknown>) => Record<string, unknown>,
): {
  calls: { name: string; args: Record<string, unknown> }[];
  client: NdmspcRoomClient;
} {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    // Presence is an internal action and is posted to its HTTP route, not through MCP.
    if (String(url).endsWith("/api/ndmspc/stats/presence")) {
      const args = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ name: "ndmspc/stats/presence", args });
      return { ok: true, status: 200, json: async () => ({ result: "success" }) };
    }
    const request = JSON.parse(String(init.body)) as {
      method: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    const name = request.method === "tools/call" ? String(request.params?.name) : request.method;
    const args = (request.params?.arguments ?? {}) as Record<string, unknown>;
    let payload: Record<string, unknown> = {};
    if (request.method === "tools/call") {
      calls.push({ name, args });
      payload = respond(name, args);
    }
    const result = {
      content: [{ type: "text", text: JSON.stringify({ result: "success", payload }) }],
    };
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  }) as unknown as typeof fetch;
  return {
    calls,
    client: new NdmspcRoomClient({ baseUrl: "http://router", fetchImpl, getOwner: () => "alice" }),
  };
}

describe("NdmspcRoomClient usage statistics", () => {
  it("asks for a window and says which UI build is asking", async () => {
    const { calls, client } = clientRecording(() => ({
      enabled: true,
      range: { name: "7d", from: 1, to: 2, bucket: 86400 },
      users: { distinct: 2, last24h: 1, last7d: 2, last30d: 4, sessions: 3 },
      rooms: { active: 1, tracked: 2, opened: 5, byProfile: { small: 2 } },
      ui: { distinct: 2, sessions: 3 },
      versions: { client: { "1.2.3": 4 }, server: { "1.0.0": 2 }, imageTag: { v1: 1 } },
      series: [{ ts: 2, users: 2, sessions: 3, rooms: 1, activeRooms: 1, idleRooms: 2 }],
    }));

    const summary = await client.stats("7d");

    expect(calls[0]).toMatchObject({
      name: "ndmspc_stats_summary",
      args: { method: "GET", range: "7d", client: "ndmspc-ui" },
    });
    expect(typeof calls[0]?.args["client_version"]).toBe("string");
    expect(summary.users.distinct).toBe(2);
    expect(summary.users.last30d).toBe(4);
    expect(summary.rooms.byProfile).toEqual({ small: 2 });
    expect(summary.versions.client).toEqual({ "1.2.3": 4 });
    expect(summary.series).toEqual([
      { ts: 2, users: 2, sessions: 3, rooms: 1, activeRooms: 1, idleRooms: 2 },
    ]);
  });

  it("asks for the caller's own rows when the scope is 'me'", async () => {
    const { calls, client } = clientRecording((name) =>
      name === "ndmspc_stats_users"
        ? { users: [{ user: "alice", roomSeconds: 60, roomSessions: 1 }] }
        : { enabled: true, scope: "me" },
    );

    const summary = await client.stats("24h", "me");
    const rows = await client.statsUsers("24h", "me");

    expect(calls[0]).toMatchObject({
      name: "ndmspc_stats_summary",
      args: { method: "GET", range: "24h", scope: "me" },
    });
    expect(calls[1]).toMatchObject({
      name: "ndmspc_stats_users",
      args: { method: "GET", range: "24h", scope: "me" },
    });
    expect(summary.scope).toBe("me");
    expect(rows.map((row) => row.user)).toEqual(["alice"]);
  });

  it("sends no scope when everyone is asked for", async () => {
    const { calls, client } = clientRecording(() => ({ enabled: true }));

    await client.stats("24h");

    expect(calls[0]?.args).not.toHaveProperty("scope");
  });

  it("names a person when an admin narrows to one user", async () => {
    const { calls, client } = clientRecording(() => ({ enabled: true, user: "bob" }));

    const summary = await client.stats("24h", "all", "bob");

    expect(calls[0]).toMatchObject({
      name: "ndmspc_stats_summary",
      args: { method: "GET", range: "24h", scope: "all", user: "bob" },
    });
    expect(summary.user).toBe("bob");
  });

  it("reports a tab's presence and exports the raw rows", async () => {
    const { calls, client } = clientRecording((name) =>
      name === "ndmspc_stats_export" ? { type: "users", csv: "ts,event\n1,connect\n" } : {},
    );

    await client.presence("hidden", "tab-1");
    const csv = await client.exportStats("24h", "users");

    expect(calls[0]).toMatchObject({
      name: "ndmspc/stats/presence",
      args: { state: "hidden", instance: "tab-1", owner: "alice", client: "ndmspc-ui" },
    });
    expect(calls[1]).toMatchObject({
      name: "ndmspc_stats_export",
      args: { range: "24h", type: "users" },
    });
    expect(csv).toBe("ts,event\n1,connect\n");
  });

  it("fills a missing answer in as disabled rather than throwing", () => {
    const summary = statsSummaryFromPayload({});
    expect(summary.enabled).toBe(false);
    expect(summary.users.distinct).toBe(0);
    expect(summary.series).toEqual([]);
  });
});
