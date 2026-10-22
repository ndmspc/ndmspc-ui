import { afterEach, describe, expect, it, vi } from "vitest";

import { runningEntry, entryMovedOn, servedEntry, uiVersionLabel, watchForUpdate } from "./version";

/** An index page naming one entry bundle. */
const PAGE = `<!doctype html><script type="module" crossorigin src="/assets/index-Cq8nUkBA.js"></script>`;

/** A `fetch` that answers the page above (or a failure). */
function pageFetch(html: string, ok = true): typeof fetch {
  return (async () => ({ ok, text: async () => html })) as unknown as typeof fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the running and served entry bundles", () => {
  it("reads the entry the page's own markup names", () => {
    vi.stubGlobal("document", {
      querySelector: () => ({ getAttribute: () => "/assets/index-Cq8nUkBA.js" }),
    });

    expect(runningEntry()).toBe("/assets/index-Cq8nUkBA.js");
  });

  it("reads the entry the server would serve now", async () => {
    vi.stubGlobal("document", { baseURI: "http://room/?room=x" });

    expect(await servedEntry(pageFetch(PAGE))).toBe("assets/index-Cq8nUkBA.js");
  });

  it("reads nothing from a failed or unreadable page", async () => {
    vi.stubGlobal("document", { baseURI: "http://room/" });

    expect(await servedEntry(pageFetch(PAGE, false))).toBe("");
    expect(await servedEntry(pageFetch("<html>nothing</html>"))).toBe("");
    expect(
      await servedEntry((async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch),
    ).toBe("");
  });
});

describe("the user menu's build label", () => {
  it("names the release version a stamped build carries", () => {
    expect(uiVersionLabel("1.2.3", "/assets/index-Cq8nUkBA.js")).toBe("v1.2.3");
    expect(uiVersionLabel("v1.2.3", "/assets/index-Cq8nUkBA.js")).toBe("v1.2.3");
  });

  it("names a git describe or a bare commit hash", () => {
    expect(uiVersionLabel("v0.0.1-rc.1-82-g4b46b9e", "/assets/index-Cq8nUkBA.js")).toBe(
      "v0.0.1-rc.1-82-g4b46b9e",
    );
    expect(uiVersionLabel("4b46b9e", "/assets/index-Cq8nUkBA.js")).toBe("v4b46b9e");
  });

  it("names the running entry for a dev build", () => {
    expect(uiVersionLabel("0.0.0", "/assets/index-Cq8nUkBA.js")).toBe("dev · index-Cq8nUkBA.js");
    expect(uiVersionLabel("", "")).toBe("dev");
  });
});

describe("watchForUpdate", () => {
  it("reports an update once the served entry has moved on", async () => {
    // Boxed: the interval takes its callback after the fact, which a plain `let` would not let tsc see.
    const box: { tick: (() => void) | null } = { tick: null };
    vi.stubGlobal("document", {
      baseURI: "http://room/",
      visibilityState: "visible",
      querySelector: () => ({ getAttribute: () => "/assets/index-oldBuild.js" }),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("window", {
      setInterval: (fn: () => void) => {
        box.tick = fn;
        return 1;
      },
      clearInterval: () => {},
    });
    vi.stubGlobal("fetch", pageFetch(PAGE));

    const onUpdate = vi.fn();
    watchForUpdate(onUpdate);

    expect(onUpdate).not.toHaveBeenCalled();
    box.tick?.();
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
  });

  it("says nothing when the served entry is the one running", async () => {
    // The page's own `src` is root-relative (`/assets/index-….js`) while the served markup is matched
    // as `assets/index-….js`; comparing those spellings directly reported every page as outdated.
    const box: { tick: (() => void) | null } = { tick: null };
    vi.stubGlobal("document", {
      baseURI: "http://room/",
      visibilityState: "visible",
      querySelector: () => ({ getAttribute: () => "/assets/index-Cq8nUkBA.js" }),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("window", {
      setInterval: (fn: () => void) => {
        box.tick = fn;
        return 1;
      },
      clearInterval: () => {},
    });
    vi.stubGlobal("fetch", pageFetch(PAGE));

    const onUpdate = vi.fn();
    watchForUpdate(onUpdate);
    box.tick?.();
    // Flush the whole check: it resolves through several awaits (fetch, text, then), so asserting after
    // one microtask would pass whether the comparison is right or wrong.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe("entryMovedOn", () => {
  it("compares the file name, whatever form the path comes in", () => {
    expect(entryMovedOn("assets/index-abc.js", "/assets/index-abc.js")).toBe(false);
    expect(entryMovedOn("/assets/index-abc.js", "assets/index-abc.js")).toBe(false);
    expect(entryMovedOn("assets/index-new.js", "/assets/index-old.js")).toBe(true);
  });

  it("says nothing when the page could not be read", () => {
    expect(entryMovedOn("", "/assets/index-abc.js")).toBe(false);
  });
});
