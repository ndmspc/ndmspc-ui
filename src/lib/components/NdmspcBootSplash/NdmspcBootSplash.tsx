/**
 * NDMSPC UI — `NdmspcBootSplash`.
 *
 * Full-viewport overlay for startup waits. It renders nothing until something
 * calls `showBootSplash(...)` — the auth service does so around the sign-in and
 * sign-out redirects, and any other boot work can do the same — and disappears on
 * `hideBootSplash()`.
 *
 * Render it once near the root of the app so it covers every screen.
 */
import { Loader2 } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { getBootSplashState, subscribeBootSplash } from "../../boot/bootSplash";

export default function NdmspcBootSplash() {
  const { visible, label } = useSyncExternalStore(
    subscribeBootSplash,
    getBootSplashState,
    getBootSplashState,
  );

  // Hand over from the static splash that ships in index.html (it covers the
  // window before the bundle runs). Removing it in an effect means the app has
  // already committed and painted when it goes.
  useEffect(() => {
    document.getElementById("boot-splash")?.remove();
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[10000] flex items-center justify-center gap-2 bg-background text-sm text-muted-foreground"
    >
      <Loader2 className="h-4 w-4 animate-spin" />
      <span>{label}</span>
    </div>
  );
}
