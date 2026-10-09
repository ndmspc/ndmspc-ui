import { beforeEach, describe, expect, it, vi } from "vitest";

describe("resolveTheme", () => {
  it("resolves `system` to the OS preference", async () => {
    const { resolveTheme } = await import("./theme");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("keeps an explicit choice regardless of the OS", async () => {
    const { resolveTheme } = await import("./theme");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("theme store", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("applies the stored theme on init and remembers changes", async () => {
    const toggle = vi.fn();
    const storage = new Map<string, string>([["ndmspc:theme", "dark"]]);
    vi.stubGlobal("document", { documentElement: { classList: { toggle } } });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
    });

    const { initTheme, setTheme, getTheme, getThemeState } = await import("./theme");
    initTheme();
    expect(getTheme()).toBe("dark");
    expect(getThemeState().resolved).toBe("dark");
    expect(toggle).toHaveBeenLastCalledWith("dark", true);

    setTheme("light");
    expect(getTheme()).toBe("light");
    expect(getThemeState().resolved).toBe("light");
    expect(storage.get("ndmspc:theme")).toBe("light");
    expect(toggle).toHaveBeenLastCalledWith("dark", false);
  });

  it("defaults to light with no stored choice, not to the system preference", async () => {
    // The OS says dark; the app still opens light, which is its own default - "System" is a choice
    // somebody makes, not what a first visit gets.
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {} }));
    vi.stubGlobal("document", { documentElement: { classList: { toggle: vi.fn() } } });

    const { initTheme, getThemeState } = await import("./theme");
    initTheme();
    expect(getThemeState()).toEqual({ theme: "light", resolved: "light" });
  });
});
