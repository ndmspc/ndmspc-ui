/**
 * The rooms view keeps up two ways: the router pushes what the socket asked to watch (the rooms list,
 * and the selected room's session) while the view is on screen, and the interval reads the list as the
 * net under that. These cover the watch lifecycle - which is also what keeps a hidden tab from holding
 * a router thread.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NdmspcRoomService } from "./NdmspcRoomService";

/** Every socket the client has opened, newest last. */
let sockets: FakeSocket[] = [];
/** The document stand-in, so the visibility the service reacts to can be driven. */
let doc: FakeDocument;

/** A WebSocket stand-in a test can drive, recording what the client sent. */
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
  /** The frames the client sent on this socket, oldest first. */
  readonly frames: Record<string, unknown>[] = [];

  constructor() {
    sockets.push(this);
  }

  send(text: string): void {
    this.frames.push(JSON.parse(text) as Record<string, unknown>);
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

  /** The last frame the client sent (the watch request, in these tests). */
  lastSent(): Record<string, unknown> {
    return this.frames[this.frames.length - 1] as Record<string, unknown>;
  }

  /** The topics the last watch request named. */
  watchedTopics(): unknown {
    const payload = this.lastSent()["payload"] as Record<string, unknown> | undefined;
    return payload?.["topics"];
  }

  /** How many watch requests this socket has carried. */
  watchCount(): number {
    return this.frames.filter((frame) => frame["path"] === "ndmspc/room/watch").length;
  }
}

/** A `document` whose visibility a test can change, as the browser would. */
class FakeDocument {
  visibilityState: "visible" | "hidden" = "visible";
  private readonly listeners = new Set<() => void>();

  addEventListener(_type: string, listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: () => void): void {
    this.listeners.delete(listener);
  }

  set(state: "visible" | "hidden"): void {
    this.visibilityState = state;
    for (const listener of this.listeners) listener();
  }
}

function latest(): FakeSocket {
  return sockets[sockets.length - 1] as FakeSocket;
}

/** The list itself, as a `rooms` push carries it inside the handler envelope. */
function listOf(rooms: unknown[]): Record<string, unknown> {
  return {
    rooms,
    ttl: 60,
    admin: false,
    profiles: {},
    defaultProfile: "small",
    imageTags: [],
    currentTag: "local",
  };
}

/** The rooms list in the handler envelope - what the router pushes and answers with. */
function listEnvelope(rooms: unknown[]): Record<string, unknown> {
  return { result: "success", payload: listOf(rooms) };
}

/** One room's session, as `room/<id>` pushes it: the document `room/backup` answers with. */
function backupEnvelope(room: string, snapshot: unknown): Record<string, unknown> {
  return {
    result: "success",
    payload: { version: 1, rooms: [{ room, name: `ndmspc-room-${room}`, snapshot }] },
  };
}

/** The watch reply: what the router says to `ndmspc/room/watch`. */
function watchEnvelope(): Record<string, unknown> {
  return { result: "success", payload: { topics: ["rooms"] } };
}

/** A service pointed at a router URL; HTTP is not what these tests exercise. */
function service(): NdmspcRoomService {
  return new NdmspcRoomService({
    baseUrl: "http://router.example",
    refreshSeconds: 30,
    fetchImpl: () => Promise.reject(new Error("these tests do not exercise HTTP")),
  });
}

/** Opens the socket and takes it to `ready`, which is what makes it watch. */
function open(rooms: NdmspcRoomService): void {
  rooms.start();
  latest().accept();
  latest().deliver({ event: "welcome" });
}

/** Answers the watch the client just sent, as the router would. */
async function answerWatch(out: Record<string, unknown>): Promise<void> {
  latest().deliver({
    event: "message_reply",
    requestId: latest().lastSent()["requestId"],
    payload: out,
  });
  // The reply resolves a promise, so what it triggers runs on a later microtask.
  await Promise.resolve();
  await Promise.resolve();
}

describe("the rooms push", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    doc = new FakeDocument();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("document", doc);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("watches the list once the socket is ready, and applies what is pushed", async () => {
    const rooms = service();
    open(rooms);

    // Ready: the client said what it is showing - the list - exactly once (a watch that repeated would
    // hammer the router; that is what remembering what was sent is for).
    expect(latest().lastSent()["path"]).toBe("ndmspc/room/watch");
    expect(latest().watchedTopics()).toEqual(["rooms"]);
    expect(latest().watchCount()).toBe(1);

    await answerWatch(watchEnvelope());
    expect(rooms.getState().watching).toBe(true);

    // A pushed change is applied exactly as a poll's answer would be.
    latest().deliver({ event: "rooms", payload: listEnvelope([{ room: "alpha" }]) });
    expect(rooms.getState().rooms.map((room) => room.room)).toEqual(["alpha"]);

    rooms.stop();
  });

  it("watches the selected room's session, and applies it when it is pushed", async () => {
    const rooms = service();
    open(rooms);
    await answerWatch(watchEnvelope());

    // Selecting a room adds it to what the socket watches; the router replaces the set, so the list is
    // still watched beside it.
    rooms.watchRoom("alpha");
    expect(latest().watchedTopics()).toEqual(["rooms", "room/alpha"]);
    await answerWatch(watchEnvelope());

    latest().deliver({ event: "room", payload: backupEnvelope("alpha", { file: "hsimple.root" }) });
    expect(rooms.getState().sessionRoom).toBe("alpha");
    expect(rooms.getState().session).toEqual({ file: "hsimple.root" });

    // Moving off it moves the watched room with it, and showing nothing watches the list alone.
    rooms.watchRoom("beta");
    expect(latest().watchedTopics()).toEqual(["rooms", "room/beta"]);

    rooms.watchRoom("");
    expect(latest().watchedTopics()).toEqual(["rooms"]);

    rooms.stop();
  });

  it("closes the socket while the view is hidden, and reopens it when it comes back", async () => {
    const rooms = service();
    open(rooms);
    await answerWatch(watchEnvelope());
    expect(rooms.getState().watching).toBe(true);

    // Off screen: no watcher is held (each one costs the router a thread), and the interval stops.
    doc.set("hidden");
    expect(rooms.getState().watching).toBe(false);
    expect(latest().readyState).toBe(FakeSocket.CLOSED);

    // Back on screen: a fresh socket, told what to watch again once it is ready.
    doc.set("visible");
    expect(sockets).toHaveLength(2);
    latest().accept();
    latest().deliver({ event: "welcome" });
    expect(latest().lastSent()["path"]).toBe("ndmspc/room/watch");

    rooms.stop();
  });

  it("does not treat a refusal as a subscription", async () => {
    const rooms = service();
    open(rooms);

    // A router that serves no pushes refuses the watch, and the interval carries the view.
    await answerWatch({
      result: "failure",
      code: "watching_off",
      error: "this router serves no pushes",
    });

    expect(rooms.getState().watching).toBe(false);
    rooms.stop();
  });

  it("does not ask again for what it is already watching", async () => {
    const rooms = service();
    open(rooms);
    await answerWatch(watchEnvelope());

    rooms.watchRoom("alpha");
    const asked = latest().watchCount();
    rooms.watchRoom("alpha"); // the same room: there is nothing new to say
    expect(latest().watchCount()).toBe(asked);

    rooms.stop();
  });

  it("reads a room with nothing stored as stored-none, not as not-read", async () => {
    const rooms = service();
    open(rooms);
    await answerWatch(watchEnvelope());
    rooms.watchRoom("alpha");

    // What `room/backup` answers for a room with no session: one room, and no `snapshot`.
    latest().deliver({ event: "room", payload: backupEnvelope("alpha", undefined) });

    expect(rooms.getState().sessionRoom).toBe("alpha");
    expect(rooms.getState().session).toBeNull();

    rooms.stop();
  });
});
