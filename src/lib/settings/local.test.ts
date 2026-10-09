import { describe, expect, it, vi } from "vitest";

import { clearAppStorage, listAppStorageKeys } from "./local";

/** A `localStorage` as the browser has it: the `length`/`key(i)` API over a map, not a plain object. */
function stubStorage(entries: Record<string, string>): Map<string, string> {
  const store = new Map(Object.entries(entries));
  vi.stubGlobal("localStorage", {
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  return store;
}

describe("the storage the app owns", () => {
  it("lists what is stored here, and leaves the sign-in library's keys alone", () => {
    stubStorage({
      "ndmspc:theme": "dark",
      "ndmspc:tour:1:done": "1",
      analytics_consent: "granted",
      "kc-callback-abc": "x",
      "keycloak-token": "y",
    });

    expect(listAppStorageKeys().sort()).toEqual([
      "analytics_consent",
      "ndmspc:theme",
      "ndmspc:tour:1:done",
    ]);
  });

  it("clears them and says how many went", () => {
    const store = stubStorage({
      "ndmspc:theme": "dark",
      "ndmspc-rooms-split": "{}",
      "kc-callback-abc": "x",
    });

    expect(clearAppStorage()).toBe(2);
    expect(store.has("ndmspc:theme")).toBe(false);
    expect(store.has("ndmspc-rooms-split")).toBe(false);
    // Clearing settings must not sign anybody out.
    expect(store.get("kc-callback-abc")).toBe("x");
  });

  it("reports nothing when storage cannot be read at all", () => {
    vi.stubGlobal("localStorage", undefined);

    expect(listAppStorageKeys()).toEqual([]);
    expect(clearAppStorage()).toBe(0);
  });
});
