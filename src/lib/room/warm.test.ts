/**
 * Asking the room to load a tool's macro when the tool is selected.
 *
 * A tool macro loads on its first use, so the first Run pays for it. Selecting the tool is the moment
 * the room can be told instead (`ndmspc/warmup`): nothing is waiting on the answer, so this must be a
 * plain request — no activity wait, no notice — sent once per tool per connection, and quiet when it
 * fails.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getActivityState } from "../activity";
import type { NdmspcMcpTool } from "../mcp";
import { NdmspcRoomSession } from "./NdmspcRoomSession";

/** Every socket opened, newest last. */
let sockets: FakeSocket[] = [];

/** A WebSocket stand-in that records what the client sends, so a test can answer it. */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState: number = FakeSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  sent: Record<string, unknown>[] = [];

  constructor() {
    sockets.push(this);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
  }

  accept(): void {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  deliver(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  /** The frames that asked for something (a request), oldest first. */
  requests(): Record<string, unknown>[] {
    return this.sent.filter((frame) => typeof frame["path"] === "string");
  }
}

function latest(): FakeSocket {
  return sockets[sockets.length - 1] as FakeSocket;
}

/** A tool as `tools/list` reports it, with the key and role the warmup request must carry. */
function tool(name: string, action?: string): NdmspcMcpTool {
  return {
    name,
    description: "",
    inputSchema: {},
    ...(action === undefined ? {} : { action }),
  };
}

/** The tools a room offers: one analysis tool and the platform's warmup control. */
const TOOLS: NdmspcMcpTool[] = [
  { ...tool("ndmspc_warmup", "ndmspc/warmup"), control: "warmup" },
  tool("ndmspc_ngnt_map", "ndmspc/ngnt/map"),
  tool("ndmspc_ngnt_open", "ndmspc/ngnt/open"),
];

/**
 * A session whose tools are already listed: the private fields are seeded because listing goes over
 * `POST /api/mcp`, and what this test is about is what is sent once the list is in hand. Seeding
 * happens after connecting, since a connection that is still opening has no list to keep.
 */
function sessionWithTools(tools: NdmspcMcpTool[] = TOOLS): NdmspcRoomSession {
  const session = new NdmspcRoomSession({
    wsUrl: "ws://room",
    apiUrl: "http://room/api",
    autoConnect: true,
  });
  connect(session);
  (session as unknown as { tools: NdmspcMcpTool[] }).tools = tools;
  return session;
}

/** Opens the socket and brings it to `ready`, as a welcomed room does. */
function connect(session: NdmspcRoomSession): void {
  session.start();
  latest().accept();
  latest().deliver({ event: "welcome", payload: { wsId: 1, username: "alice", role: "owner" } });
}

describe("warming a tool on selection", () => {
  beforeEach(() => {
    sockets = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the tool's handler key to the warmup control action", async () => {
    const session = sessionWithTools();

    void session.warm("ndmspc_ngnt_map");

    const requests = latest().requests();
    const sent = requests[requests.length - 1];
    // The room resolves a handler key, and the tool's own `action` is what carries one that cannot
    // be recovered from the flattened MCP name.
    expect(sent?.["path"]).toBe("ndmspc/warmup");
    expect(sent?.["method"]).toBe("POST");
    expect(sent?.["payload"]).toEqual({ action: "ndmspc/ngnt/map" });
    session.dispose();
  });

  it("falls back to the flattened name when the tool published no key", async () => {
    const session = sessionWithTools([tool("ndmspc_warmup"), tool("ndmspc_ngnt_map")]);

    void session.warm("ndmspc_ngnt_map");

    expect(latest().requests().at(-1)?.["payload"]).toEqual({ action: "ndmspc/ngnt/map" });
    session.dispose();
  });

  it("asks once per tool per connection", async () => {
    const session = sessionWithTools();

    // A user passing over the same tool again and again is a selection moving, not new work.
    void session.warm("ndmspc_ngnt_map");
    void session.warm("ndmspc_ngnt_map");
    void session.warm("ndmspc_ngnt_map");

    expect(latest().requests()).toHaveLength(1);
    session.dispose();
  });

  it("raises no activity wait, unlike an invoke", async () => {
    const session = sessionWithTools();
    const before = getActivityState().operations.length;

    void session.warm("ndmspc_ngnt_map");

    // `invoke` publishes "Tool · <action>" while it runs; a warmup is not something the user asked
    // for, so nothing is announced — the overlay stays where it was, and the request still went out.
    expect(getActivityState().operations).toHaveLength(before);
    expect(latest().requests()).toHaveLength(1);
    session.dispose();
  });

  it("sends nothing while the connection is down", async () => {
    const session = sessionWithTools();
    // The socket is closed again before the selection: warming is pointless then, and the tool
    // loads on its first call instead.
    session.disconnect();
    sockets = [];
    session.connect();
    // Still opening: `connected` is false, so nothing is asked of a room that cannot answer yet.
    void session.warm("ndmspc_ngnt_map");
    expect(sockets.flatMap((socket) => socket.requests())).toHaveLength(0);
    session.dispose();
  });
});
