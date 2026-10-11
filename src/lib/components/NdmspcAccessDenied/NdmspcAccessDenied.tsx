/**
 * NDMSPC UI — `NdmspcAccessDenied`.
 *
 * The full-viewport screen shown when the server refused this user after sign-in (the deployment
 * keeps an allowed-user list; this user is not on it). It covers every view — nothing the user could
 * click would be admitted — and shows the deployment's own message, which is where a request for
 * access goes. It clears itself when a connection is served again.
 *
 * Render it once, near the root of the app.
 */
import { ShieldX } from "lucide-react";
import { useSyncExternalStore } from "react";

import { getAccessDenied, subscribeAccessDenied } from "../../access/accessDenied";
import { cn } from "../../utils";

/** Props for {@link NdmspcAccessDenied}. */
export interface NdmspcAccessDeniedProps {
  /** Extra classes for the covering element. */
  className?: string;
  /** The heading shown above the server's message. */
  title?: string;
}

export default function NdmspcAccessDenied({
  className,
  title = "You don’t have access to this service",
}: NdmspcAccessDeniedProps) {
  const state = useSyncExternalStore(subscribeAccessDenied, getAccessDenied, getAccessDenied);
  if (state === null) return null;

  return (
    <div
      role="alert"
      className={cn(
        // Above every other layer — the activity dialog (10000), the tutorial stage (10005) and the
        // menus/selects (10010/10020) — because none of them can be used when the user is refused.
        "fixed inset-0 z-[10030] flex items-center justify-center bg-background p-6",
        className,
      )}
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 text-center shadow-sm">
        <ShieldX className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 text-sm font-semibold text-foreground">{title}</h2>
        <p className="mt-1.5 text-xs text-muted-foreground">{state.message}</p>
      </div>
    </div>
  );
}
