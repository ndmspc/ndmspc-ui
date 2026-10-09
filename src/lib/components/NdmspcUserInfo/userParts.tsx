/**
 * NDMSPC UI — the presentational pieces of a signed-in user, shared by `NdmspcUserInfo` and
 * `NdmspcUserMenu`. Components only, so React Fast Refresh stays happy; the helpers live in
 * `profile.ts`.
 */
import { UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import type { NdmspcUserProfile } from "../../auth/types";
import { cn } from "../../utils";
import { displayNameOf } from "./profile";

/** The user's avatar: the profile picture, else a muted person glyph. Size it with `className`. */
export function UserAvatar({
  profile,
  className,
}: {
  profile: NdmspcUserProfile;
  className?: string;
}) {
  if (profile.avatarUrl) {
    return (
      <img
        src={profile.avatarUrl}
        alt={displayNameOf(profile)}
        className={cn("rounded-full object-cover", className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "flex items-center justify-center rounded-full bg-muted text-muted-foreground",
        className,
      )}
    >
      <UserRound className="h-4 w-4" />
    </span>
  );
}

/**
 * Re-renders its children once a second with the current time, so the countdowns stay accurate while
 * only this subtree re-renders — the profile around it (avatar, roles, …) is left alone. Mount it
 * only while a profile is shown, so no timer runs for an anonymous user.
 */
export function Ticker({ children }: { children: (now: number) => ReactNode }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // setState from a timer callback, not synchronously in the effect.
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  return <>{children(now)}</>;
}
