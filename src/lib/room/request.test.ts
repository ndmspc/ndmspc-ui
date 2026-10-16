/**
 * How long a reply is waited for. A tool can say that its action takes as long as it takes — an import
 * over a sparse of unknown size does — and then the wait must outlast the work: giving up while the room
 * is still importing would lose the reply that says where the file went.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_REQUEST_TIMEOUT_MS, NdmspcWsClient } from "./NdmspcWsClient";

/** Every socket the client has opened, newest last. */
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

  /** The frames the client sent, oldest first. */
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

  /** The id of the last request the client sent. */
  lastRequestId(): string {
    return String(this.sent[this.sent.length - 1]?.["requestId"] ?? "");
  }

  /** Answer a request the way the room does. */
  answer(requestId: string, payload: unknown): void {
    this.deliver({ event: "message_reply", requestId, payload });
  }
}

/** The socket the client most recently opened. */
function latest(): FakeSocket {
  return sockets[sockets.length - 1] as FakeSocket;
}

/** A client that is connected and ready, as one is once a room has welcomed it. */
function connectedClient(): NdmspcWsClient {
  const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
  client.connect();
  latest().accept();
  latest().deliver({ event: "welcome" });
  return client;
}

describe("waiting for an action's reply", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("waits without a limit when the action asks for none", async () => {
    const client = connectedClient();

    const pending = client.request({ method: "POST", path: "rbrowser/import", timeoutMs: 0 });
    // An import can run far longer than any timeout worth writing: a day later the request is still
    // waiting rather than rejected.
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);

    latest().answer(latest().lastRequestId(), {
      result: "success",
      open: { action: "ndmspc/ngnt/open" },
    });
    await expect(pending).resolves.toMatchObject({
      payload: { result: "success", open: { action: "ndmspc/ngnt/open" } },
    });
    client.dispose();
  });

  it("waits an hour by default", () => {
    // A run can take far longer than the five minutes this used to be. The wait for a reply that names no
    // limit of its own is an hour — generous, and still a limit: Cancel is what ends a wait sooner, and an
    // action whose length is not known at all asks for none (`timeoutMs: 0`, covered above).
    expect(DEFAULT_REQUEST_TIMEOUT_MS).toBe(60 * 60 * 1000);
  });

  it("gives up on a reply once the limit it was given passes", async () => {
    const client = connectedClient();

    const pending = client.request({ method: "POST", path: "ngnt/map", timeoutMs: 50 });
    const rejection = expect(pending).rejects.toThrow(/within 50 ms/);
    await vi.advanceTimersByTimeAsync(51);
    await rejection;
    // And a cancel is not what happened: the room may still be working, so the caller is told it gave up.
    expect(client.cancel(latest().lastRequestId())).toBe(false);
    client.dispose();
  });
});
