import { afterEach, describe, expect, it } from "vitest";

import {
  finishedTours,
  forgetTour,
  helpPointerSeen,
  markHelpPointerSeen,
  markTourFinished,
  markTourSeen,
  subscribeFinishedTour,
  tourSeen,
} from "./seen";

/** A working `localStorage`, backed by a Map. */
function installStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        key: (index: number) => [...store.keys()][index] ?? null,
        get length() {
          return store.size;
        },
      },
    },
  });
  return store;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("tour first-access memory", () => {
  it("is not seen and does not throw without storage", () => {
    expect(tourSeen()).toBe(false);
    expect(() => markTourSeen()).not.toThrow();
  });

  it("remembers each version on its own", () => {
    installStorage();
    expect(tourSeen(3)).toBe(false);
    markTourSeen(3);
    expect(tourSeen(3)).toBe(true);
    expect(tourSeen(4)).toBe(false);
  });

  it("survives a storage that refuses to be read or written", () => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem() {
            throw new Error("blocked");
          },
          setItem() {
            throw new Error("blocked");
          },
        },
      },
    });
    expect(tourSeen()).toBe(false);
    expect(() => markTourSeen()).not.toThrow();
  });

  it("remembers the one-time Help pointer on its own", () => {
    installStorage();
    expect(helpPointerSeen()).toBe(false);
    markHelpPointerSeen();
    expect(helpPointerSeen()).toBe(true);
    expect(tourSeen(1)).toBe(false);
  });

  it("forgets the Help pointer along with the tour", () => {
    installStorage();
    markTourSeen(1);
    markHelpPointerSeen();
    forgetTour();
    expect(tourSeen(1)).toBe(false);
    expect(helpPointerSeen()).toBe(false);
  });
});

describe("the tours walked to their end", () => {
  it("reads as nothing finished without storage", () => {
    expect(finishedTours().size).toBe(0);
    expect(() => markTourFinished("ngnt_open#0")).not.toThrow();
  });

  it("remembers each tour on its own", () => {
    installStorage();
    forgetTour();
    expect([...finishedTours()]).toEqual([]);
    markTourFinished("ngnt_open#0");
    expect([...finishedTours()]).toEqual(["ngnt_open#0"]);
    markTourFinished("browser_browse#1");
    expect(finishedTours().has("browser_browse#1")).toBe(true);
    // Still the first one: one key each, not one "someone finished something" for them all.
    expect(finishedTours().has("ngnt_open#0")).toBe(true);
  });

  it("hands back the same set while it says the same thing", () => {
    installStorage();
    forgetTour();
    // A `useSyncExternalStore` reader compares what it is handed, so an unchanging answer is the same
    // object — and a changed one is not.
    const before = finishedTours();
    expect(finishedTours()).toBe(before);
    markTourFinished("ngnt_open#0");
    expect(finishedTours()).not.toBe(before);
  });

  it("tells a subscriber when a tour is finished, and when they are forgotten", () => {
    installStorage();
    forgetTour();
    let told = 0;
    const unsubscribe = subscribeFinishedTour(() => {
      told += 1;
    });
    markTourFinished("ngnt_open#0");
    forgetTour();
    unsubscribe();
    markTourFinished("ngnt_open#1");
    expect(told).toBe(2);
  });

  it("forgets them with the rest of the tour", () => {
    installStorage();
    markTourSeen(1);
    markTourFinished("ngnt_open#0");
    forgetTour();
    expect(finishedTours().size).toBe(0);
    expect(tourSeen(1)).toBe(false);
  });
});
