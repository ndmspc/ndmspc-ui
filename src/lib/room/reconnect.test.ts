/**
 * A room's socket is closed routinely by the platform that fronts it (Knative bounds the lifetime of
 * every request, a websocket included), so the client reconnects on its own. These cover that a view
 * can tell such a socket from one that is genuinely down, which is what keeps the room's tool list
 * from blinking every few minutes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getActivityState } from "../activity";
import { connectionDropped, NdmspcRoomSession } from "./NdmspcRoomSession";
import { NdmspcWsClient } from "./NdmspcWsClient";
import { MAX_RECONNECT_ATTEMPTS } from "./types";

/** Every socket the client has opened, newest last. */
let sockets: FakeSocket[] = [];

/** A WebSocket stand-in a test can drive: it accepts, delivers frames, and drops. */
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

  constructor() {
    sockets.push(this);
  }

  send(): void {
    // Nothing to do: these tests do not exercise requests.
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
  }

  /** The server took the connection. */
  accept(): void {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  /** The server sent a frame. */
  deliver(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  /** The connection went away (the platform closed it, or the network did). */
  drop(): void {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }
}

/** The socket the client most recently opened. */
function latest(): FakeSocket {
  return sockets[sockets.length - 1] as FakeSocket;
}

describe("connect, then a socket the platform closes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("is reconnecting after a loss, and not once it is ready again", () => {
    const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
    client.connect();
    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(client.getState().phase).toBe("ready");
    expect(client.getState().reconnecting).toBe(false);

    // The platform closes the long-lived connection: wanted, so the client asks for it again.
    latest().drop();
    expect(client.getState().phase).toBe("idle");
    expect(client.getState().reconnecting).toBe(true);

    // Still reconnecting while the new socket is opening - so a view does not blink in between.
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    expect(client.getState().phase).toBe("connecting");
    expect(client.getState().reconnecting).toBe(true);

    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(client.getState().phase).toBe("ready");
    expect(client.getState().reconnecting).toBe(false);
    client.dispose();
  });

  it("clears the message log without dropping the connection", () => {
    const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
    client.connect();
    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(client.getState().messages.length).toBeGreaterThan(0);

    client.clearMessages();
    expect(client.getState().messages).toEqual([]);
    expect(client.getState().phase).toBe("ready");
    client.dispose();
  });

  it("is not reconnecting after a deliberate disconnect", () => {
    const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
    client.connect();
    latest().accept();
    latest().deliver({ event: "welcome" });

    client.disconnect();
    expect(client.getState().phase).toBe("idle");
    expect(client.getState().reconnecting).toBe(false);
    client.dispose();
  });
});

describe("waiting for a room that is opening", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("can be cancelled, and cancelling stops the attempt", () => {
    const before = getActivityState().operations.length;
    const session = new NdmspcRoomSession({ apiUrl: "http://room/api" });
    session.start();

    // The room is cold (scaled to zero), so the socket is opening: the wait says so and offers a way out.
    const wait = getActivityState().active;
    expect(wait?.label).toBe("Room · opening");
    expect(wait?.cancel).toBeDefined();
    expect(getActivityState().operations).toHaveLength(before + 1);

    wait?.cancel?.();

    // The wait is over, and the client stays down: a connection the user called off must not be retried.
    expect(getActivityState().operations).toHaveLength(before);
    expect(session.getState().phase).toBe("idle");
    expect(session.getState().reconnecting).toBe(false);
    session.dispose();
  });

  it("ends the wait when the view disconnects", () => {
    const before = getActivityState().operations.length;
    const session = new NdmspcRoomSession({ apiUrl: "http://room/api" });
    session.start();

    expect(getActivityState().active?.label).toBe("Room · opening");
    expect(getActivityState().operations).toHaveLength(before + 1);

    // Disconnecting from the view is the other way out of the wait, and it has to take the dialog
    // with it - not leave "Room · opening" on screen over a connection that is already down.
    session.disconnect();
    expect(getActivityState().operations).toHaveLength(before);
    expect(session.getState().phase).toBe("idle");
    session.dispose();
  });
});

describe("whether a connection that is down has dropped the room's data", () => {
  it("keeps it while the socket is coming back, and drops it when it is gone", () => {
    expect(connectionDropped({ connected: false, reconnecting: true })).toBe(false);
    expect(connectionDropped({ connected: false, reconnecting: false })).toBe(true);
    expect(connectionDropped({ connected: true, reconnecting: false })).toBe(false);
  });
});

describe("a room that stops answering", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Runs the backoff schedule, failing every socket it opens, until the client stops asking. */
  function failEveryAttempt(client: NdmspcWsClient): void {
    for (let i = 0; i < MAX_RECONNECT_ATTEMPTS + 2; i++) {
      vi.advanceTimersByTime(30_000);
      latest().drop();
      if (client.getState().reconnectExhausted) return;
    }
  }

  it("gives up, rather than reconnecting for ever", () => {
    const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
    client.connect();
    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(client.getState().phase).toBe("ready");

    // The room is gone: every socket that follows is dropped without an answer.
    latest().drop();
    failEveryAttempt(client);

    const state = client.getState();
    expect(state.reconnectExhausted).toBe(true);
    expect(state.reconnecting).toBe(false);
    // It stops: no further socket is opened once it has given up.
    const opened = sockets.length;
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(opened);
    client.dispose();
  });

  it("asks again when the user reconnects, with a fresh budget", () => {
    const client = new NdmspcWsClient({ wsUrl: "ws://room", getToken: () => "" });
    client.connect();
    latest().accept();
    latest().deliver({ event: "welcome" });
    latest().drop();
    failEveryAttempt(client);
    expect(client.getState().reconnectExhausted).toBe(true);

    client.connect();
    expect(client.getState().reconnectExhausted).toBe(false);
    expect(client.getState().phase).toBe("connecting");

    // And it comes back: the flag stays clear once it is ready again.
    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(client.getState().phase).toBe("ready");
    expect(client.getState().reconnectExhausted).toBe(false);
    client.dispose();
  });

  it("keeps the opening wait through the first connection's retries", () => {
    /** The labels currently on the overlay — the connection wait is one of them, or is not. */
    const waits = () => getActivityState().operations.map((operation) => operation.label);

    const session = new NdmspcRoomSession({ apiUrl: "http://room/api" });
    session.start();
    expect(waits()).toContain("Room · opening");

    // The cold room refuses the first socket while its pod starts. The client retries, and that is
    // the same opening wait - not a reconnect of a room that was already up.
    latest().drop();
    expect(session.getState().phase).toBe("idle");
    expect(session.getState().reconnecting).toBe(true);
    expect(waits()).toContain("Room · opening");

    vi.advanceTimersByTime(1000);
    expect(session.getState().phase).toBe("connecting");
    expect(waits()).toContain("Room · opening");

    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(waits()).not.toContain("Room · opening");
    session.dispose();
  });

  it("does not block the page with the opening wait while reconnecting", () => {
    /** The labels currently on the overlay — the connection wait is one of them, or is not. */
    const waits = () => getActivityState().operations.map((operation) => operation.label);

    const session = new NdmspcRoomSession({ apiUrl: "http://room/api" });
    session.start();
    // First connection: the wait is right, and it says what it is doing.
    expect(waits()).toContain("Room · opening");

    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(waits()).not.toContain("Room · opening");

    // The platform closes it and the client retries: no overlay over a reconnect. (The tool list may
    // raise its own wait here; only the connection one is under test.)
    latest().drop();
    vi.advanceTimersByTime(1000);
    expect(session.getState().phase).toBe("connecting");
    expect(session.getState().reconnecting).toBe(true);
    expect(waits()).not.toContain("Room · opening");
    session.dispose();
  });
});
