/**
 * NDMSPC UI — the "a new version is available" notice.
 *
 * A small corner banner rather than a modal: the app is still usable, and a reload is all it takes to
 * pick up the new build (see `./version` for why a tab left open needs one). Mounted once, beside the
 * other app-wide overlays.
 */
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { reloadPage, watchForUpdate } from "./version";

export default function VersionNotice() {
  const [outdated, setOutdated] = useState(false);

  // Stop watching once it is known: there is nothing further to say.
  useEffect(() => {
    if (outdated) return;
    return watchForUpdate(() => setOutdated(true));
  }, [outdated]);

  if (!outdated) return null;
  return (
    <div
      role="status"
      title="This tab is running an older build of the page; reloading loads the build the server serves now."
      // The bottom centre is the version switcher's; the corner is where a transient notice belongs.
      className="fixed right-4 bottom-4 z-[9999] flex items-center gap-2 rounded-full border border-border/60 bg-background/90 py-1 pr-1 pl-3 text-[11px] text-muted-foreground shadow-lg backdrop-blur-md"
    >
      <span>The web app has been updated — reload to load the new version.</span>
      <button
        type="button"
        onClick={() => reloadPage()}
        className="flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <RefreshCw className="h-3 w-3" />
        Reload
      </button>
    </div>
  );
}
