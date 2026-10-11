import { afterEach, describe, expect, it, vi } from "vitest";

/** An in-memory `localStorage`, installed before the module is imported (it reads it at load). */
function installStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("auto-save setting", () => {
  it("defaults to on and remembers a choice", async () => {
    const store = installStorage();
    const mod = await import("./autosave");

    expect(mod.getAutoSave()).toBe(true);

    let notified = 0;
    const off = mod.subscribeAutoSave(() => {
      notified += 1;
    });
    mod.setAutoSave(false);

    expect(mod.getAutoSave()).toBe(false);
    expect(notified).toBe(1);
    expect(store.get("ndmspc:autosave")).toBe("0");

    off();
    mod.setAutoSave(true);
    expect(notified).toBe(1);
  });

  it("reads a stored choice", async () => {
    installStorage({ "ndmspc:autosave": "0" });
    const mod = await import("./autosave");

    expect(mod.getAutoSave()).toBe(false);
  });
});
