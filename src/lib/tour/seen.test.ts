import { afterEach, describe, expect, it } from "vitest";

import { forgetTour, helpPointerSeen, markHelpPointerSeen, markTourSeen, tourSeen } from "./seen";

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
