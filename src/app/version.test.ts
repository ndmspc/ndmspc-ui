import { afterEach, describe, expect, it, vi } from "vitest";

import { runningEntry, servedEntry, watchForUpdate } from "./version";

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
    vi.stubGlobal("document", {
      baseURI: "http://room/",
      visibilityState: "visible",
      querySelector: () => ({ getAttribute: () => "/assets/index-Cq8nUkBA.js" }),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("window", { setInterval: () => 1, clearInterval: () => {} });
    vi.stubGlobal("fetch", pageFetch(PAGE));

    const onUpdate = vi.fn();
    watchForUpdate(onUpdate);
    await Promise.resolve();

    expect(onUpdate).not.toHaveBeenCalled();
  });
});
