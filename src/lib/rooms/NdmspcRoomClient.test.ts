import { describe, expect, it, vi } from "vitest";

import { NdmspcRoomClient } from "./NdmspcRoomClient";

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
});
