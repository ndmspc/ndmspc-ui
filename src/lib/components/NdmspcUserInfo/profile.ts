/**
 * NDMSPC UI — the user-profile helpers shared by `NdmspcUserInfo` and `NdmspcUserMenu`.
 *
 * Internal to the library (not exported from the package barrel): the display-name rule, role
 * filtering, and the token-expiry tone/duration — so the two surfaces that show a signed-in user
 * cannot drift apart. The presentational pieces live in `userParts.tsx` (components-only, so React
 * Fast Refresh stays happy).
 */
import type { NdmspcUserProfile } from "../../auth/types";

/** Remaining lifetime below this turns the token-expiry line orange. */
export const EXPIRY_WARNING_MS = 10 * 60 * 1000;

/** How an expiry reads: already expired, about to expire, or fine. */
export type ExpiryTone = "expired" | "warning" | "normal";

/** Keycloak built-in realm roles that are never worth showing as badges. */
const BUILT_IN_ROLES = new Set(["offline_access", "uma_authorization"]);

/** The name to show for a profile: its display name, else the username, else the id. */
export function displayNameOf(profile: NdmspcUserProfile): string {
  return profile.name ?? profile.username ?? profile.id;
}

/** The profile's roles worth showing — the built-in ones are dropped. */
export function meaningfulRoles(profile: NdmspcUserProfile): string[] {
  return (profile.roles ?? []).filter(isMeaningfulRole);
}

/** Drops the built-in roles (`default-roles-<realm>`, `offline_access`, …). */
function isMeaningfulRole(role: string): boolean {
  return !BUILT_IN_ROLES.has(role) && !role.startsWith("default-roles-");
}

/** The tone a remaining lifetime reads as. */
export function expiryTone(remainingMs: number): ExpiryTone {
  if (remainingMs <= 0) return "expired";
  return remainingMs < EXPIRY_WARNING_MS ? "warning" : "normal";
}

/** The text colour for an expiry tone. */
export function expiryToneClass(tone: ExpiryTone): string {
  if (tone === "expired") return "text-destructive";
  if (tone === "warning") return "text-amber-600";
  return "text-muted-foreground";
}

/** Compact remaining lifetime, e.g. `1h 05m 03s`, `4m 12s` or `9s`. */
export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}
