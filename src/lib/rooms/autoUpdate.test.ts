import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { needsUpdateOnEntry, roomAutoUpdate, setRoomAutoUpdate } from "./autoUpdate";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("roomAutoUpdate", () => {
  it("is locked for a room nobody has asked about", () => {
    // The point of the lock: a room that has not been told to follow stays on the revision it runs, which
    // is what every room did before this setting existed.
    expect(roomAutoUpdate("alpha")).toBe(false);
  });

  it("remembers the choice per room", () => {
    setRoomAutoUpdate("alpha", true);
    expect(roomAutoUpdate("alpha")).toBe(true);
    // Another room is untouched by it: the choice is the room's, not the browser's.
    expect(roomAutoUpdate("beta")).toBe(false);

    setRoomAutoUpdate("alpha", false);
    expect(roomAutoUpdate("alpha")).toBe(false);
  });

  it("stores a lock explicitly, so it can be told from never asked", () => {
    setRoomAutoUpdate("alpha", false);
    expect(store.get("ndmspc:room-auto-update.alpha")).toBe("0");
  });

  it("is locked when storage is unavailable, and does not throw when asked to remember", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("private mode");
        },
        setItem: () => {
          throw new Error("private mode");
        },
      },
    });
    expect(roomAutoUpdate("alpha")).toBe(false);
    expect(() => setRoomAutoUpdate("alpha", true)).not.toThrow();
  });

  it("ignores a room with no id", () => {
    expect(roomAutoUpdate("")).toBe(false);
    expect(() => setRoomAutoUpdate("", true)).not.toThrow();
    expect(store.size).toBe(0);
  });
});

describe("needsUpdateOnEntry", () => {
  const idle = { room: "alpha", active: false, imageTag: "v1" };

  it("is true only for an unlocked, idle room that is behind", () => {
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true }, { tag: "v2" })).toBe(true);
  });

  it("never rolls a locked room, whoever moves", () => {
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: false }, { tag: "v2" })).toBe(false);
    // Locked is also the answer for a room nobody has asked about.
    expect(needsUpdateOnEntry(idle, { tag: "v2" })).toBe(false);
  });

  it("never rolls a room that has somebody in it, and never guesses when it is not told", () => {
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true, active: true }, { tag: "v2" })).toBe(
      false,
    );
    // The router says `replicas > 0` or nothing; an unreported room is left alone rather than rolled on
    // a guess (its `state` word would not answer this - a `ready` room with no pod is a room to roll).
    expect(
      needsUpdateOnEntry({ ...idle, autoUpdate: true, active: undefined }, { tag: "v2" }),
    ).toBe(false);
    // Not even when the images differ: an active room is never rolled out from under its work.
    expect(
      needsUpdateOnEntry(
        { ...idle, autoUpdate: true, active: true, image: "repo/base:v1" },
        { image: "repo/base:v2" },
      ),
    ).toBe(false);
  });

  it("does nothing when the room is already current, or nothing is reported", () => {
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true }, { tag: "v1" })).toBe(false);
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true }, {})).toBe(false);
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true }, { tag: "" })).toBe(false);
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: true, imageTag: "" }, { tag: "v2" })).toBe(
      false,
    );
  });

  it("compares the whole image when the deployment names one, like the router does", () => {
    const runs = { ...idle, autoUpdate: true, image: "repo/base:v1", imageTag: "v1" };
    expect(needsUpdateOnEntry(runs, { image: "repo/base:v2", tag: "v2" })).toBe(true);
    expect(needsUpdateOnEntry(runs, { image: "repo/base:v1", tag: "v1" })).toBe(false);
    // The point of comparing images: the same tag on another image is still behind. A re-pushed `latest`
    // (or a reused `local`) would otherwise read as "already current".
    expect(needsUpdateOnEntry(runs, { image: "repo/base:v1-rebuilt", tag: "v1" })).toBe(true);
    // A room whose image the router did not report is not rolled on a guess.
    expect(
      needsUpdateOnEntry({ ...idle, autoUpdate: true, image: "" }, { image: "repo/base:v2" }),
    ).toBe(false);
  });

  it("falls back to the tag when the deployment reports no image", () => {
    const runs = { ...idle, autoUpdate: true, image: "repo/base:v1", imageTag: "v1" };
    expect(needsUpdateOnEntry(runs, { tag: "v2" })).toBe(true);
    expect(needsUpdateOnEntry(runs, { tag: "v1" })).toBe(false);
  });

  it("follows the choice this browser remembers when the router reports none", () => {
    setRoomAutoUpdate("alpha", true);
    expect(needsUpdateOnEntry(idle, { tag: "v2" })).toBe(true);
    setRoomAutoUpdate("alpha", false);
    expect(needsUpdateOnEntry(idle, { tag: "v2" })).toBe(false);
  });

  it("lets the room's own record override what this browser remembers", () => {
    // The router is the authority: a room locked on itself is locked here too, whatever the browser says.
    setRoomAutoUpdate("alpha", true);
    expect(needsUpdateOnEntry({ ...idle, autoUpdate: false }, { tag: "v2" })).toBe(false);
  });
});
