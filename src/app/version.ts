/**
 * NDMSPC UI — noticing that the page has been served a newer build.
 *
 * The page is served `no-cache` and its assets are content-hashed, so a **reload** always picks up the
 * current bundle. But a tab left open across a deploy keeps running the bundle it loaded, and its lazy
 * imports (jsroot's painters, most of the app) then ask for chunk names the new image no longer has — a
 * 404 that reads as a broken app. This watches the page the server would serve now, and says so when its
 * entry bundle has moved on, so all the user has to do is reload.
 */

/** The entry bundle an index page names, e.g. `assets/index-Cq8nUkBA.js`. */
const ENTRY = /assets\/index-[A-Za-z0-9_-]+\.js/;

/**
 * The entry bundle's own file name, so the two ways it is read are compared in one form: the page's
 * `src` attribute is `/assets/index-….js` (a root-relative path, leading slash) while the served
 * markup is matched as `assets/index-….js` (no leading slash) — comparing those directly would report
 * every page as outdated.
 */
function entryName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Whether the served entry is one the page is not running — the page has been left behind. Both
 *  sides may come as a path (`/assets/index-….js`) or a bare match (`assets/index-….js`). */
export function entryMovedOn(served: string, running: string): boolean {
  return served !== "" && entryName(served) !== entryName(running);
}

/** The entry bundle this page is running, as its own markup names it ("" when it cannot be told). */
export function runningEntry(): string {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  return script?.getAttribute("src") ?? "";
}

/**
 * The label the user menu shows for this build.
 *
 * A release build carries its package version. A dev/local build (`0.0.0`, or nothing stamped)
 * instead names the entry bundle it is running, so two local builds are still distinguishable and
 * the menu never claims a version the build does not have.
 */
export function uiVersionLabel(pkgVersion: string, runningEntryPath: string): string {
  const version = pkgVersion.trim();
  if (version !== "" && version !== "0.0.0")
    return version.startsWith("v") ? version : `v${version}`;
  const entry = entryName(runningEntryPath);
  return entry !== "" ? `dev · ${entry}` : "dev";
}

/** The entry bundle the server would serve now, or "" when the page cannot be read. */
export async function servedEntry(fetchImpl: typeof fetch = fetch): Promise<string> {
  let html = "";
  try {
    const response = await fetchImpl(document.baseURI, { cache: "no-store" });
    if (!response.ok) return "";
    html = await response.text();
  } catch {
    return "";
  }
  return ENTRY.exec(html)?.[0] ?? "";
}

/** Reload the page: the whole bundle is fetched again, and the page itself is not cached. */
export function reloadPage(): void {
  window.location.reload();
}

/**
 * Call `onUpdate` once the served entry differs from the one the page loaded with. It re-checks on an
 * interval and whenever the tab becomes visible again, and stops after the first change (or when the
 * caller's cleanup runs). A page whose own entry cannot be told is left alone.
 */
export function watchForUpdate(
  onUpdate: () => void,
  { intervalMs = 60_000 }: { intervalMs?: number } = {},
): () => void {
  const running = runningEntry();
  if (running === "") return () => {};
  let stopped = false;
  const check = (): void => {
    void servedEntry().then((served) => {
      if (stopped || !entryMovedOn(served, running)) return;
      stopped = true;
      onUpdate();
    });
  };
  const timer = window.setInterval(check, intervalMs);
  const onVisible = (): void => {
    if (document.visibilityState === "visible") check();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
