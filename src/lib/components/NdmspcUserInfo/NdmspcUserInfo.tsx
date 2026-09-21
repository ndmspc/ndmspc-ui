/**
 * NDMSPC UI — `NdmspcUserInfo`.
 *
 * Displays the current authentication state: a loading placeholder while the
 * service initializes, the user profile once authenticated, and one sign-in
 * action per configured option otherwise.
 *
 * Must be rendered inside `NdmspcAuthProvider`.
 */
import { Loader2, LogIn, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { useNdmspcAuth } from "../../react/useNdmspcAuth";
import { cn } from "../../utils";

export interface NdmspcUserInfoProps {
  className?: string;
  /** `inline` renders a compact row; `card` adds a framed container. */
  variant?: "inline" | "card";
  /** Show role badges for an authenticated user. Defaults to `true`. */
  showRoles?: boolean;
  /** Show which provider authenticated the user. Defaults to `true`. */
  showProvider?: boolean;
  /** Show when the access token expires. Defaults to `true`. */
  showTokenExpiry?: boolean;
  /**
   * Show when the provider session has to be re-authenticated. Defaults to
   * `false`: it is not actionable for the user — for a brokered login the session
   * belongs to the broker (Keycloak), not to the provider they interact with, so
   * it does not tell them when they will be asked to sign in again. The value is
   * still in the auth state (`sessionExpiresAt`) for callers that want it.
   */
  showSession?: boolean;
}

export default function NdmspcUserInfo({
  className,
  variant = "inline",
  showRoles = true,
  showProvider = true,
  showTokenExpiry = true,
  showSession = false,
}: NdmspcUserInfoProps) {
  const {
    status,
    profile,
    providerId,
    tokenExpiresAt,
    sessionExpiresAt,
    error,
    options,
    login,
    logout,
  } = useNdmspcAuth();

  const containerClass = cn(
    "flex items-center gap-3 text-sm text-foreground",
    variant === "card" && "rounded-lg border border-border bg-card p-4",
    className,
  );

  if (status === "initializing") {
    return (
      <div className={containerClass} aria-busy="true">
        <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
        <div className="flex flex-col gap-1">
          <div className="h-3 w-24 animate-pulse rounded bg-muted" />
          <div className="h-3 w-32 animate-pulse rounded bg-muted" />
        </div>
      </div>
    );
  }

  const signingOut = status === "signing-out";
  if ((status === "authenticated" || signingOut) && profile) {
    const roles = (profile.roles ?? []).filter(isMeaningfulRole);
    const displayName = profile.name ?? profile.username ?? profile.id;
    const providerLabel =
      options.find((option) => option.providerId === providerId)?.label ?? providerId;
    const expiryTimeLabel =
      tokenExpiresAt !== null ? new Date(tokenExpiresAt).toLocaleTimeString() : null;
    const sessionTimeLabel =
      sessionExpiresAt !== null ? new Date(sessionExpiresAt).toLocaleTimeString() : null;

    return (
      <div className={containerClass}>
        {profile.avatarUrl ? (
          <img
            src={profile.avatarUrl}
            alt={displayName}
            className="h-9 w-9 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UserRound className="h-4 w-4" />
          </span>
        )}

        <div className="flex flex-col">
          <span className="flex items-center gap-2 font-medium leading-tight">
            {displayName}
            {showProvider && providerLabel ? (
              <span className="inline-flex items-center rounded-sm border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {providerLabel}
              </span>
            ) : null}
          </span>
          {profile.username ? (
            <span className="text-xs text-muted-foreground">@{profile.username}</span>
          ) : null}
          {profile.email ? (
            <span className="text-xs text-muted-foreground">{profile.email}</span>
          ) : null}
          {/* Only this subtree re-renders each second, not the profile around it. */}
          <Ticker>
            {(now) => {
              const remainingMs = tokenExpiresAt !== null ? tokenExpiresAt - now : null;
              const tokenExpired = remainingMs !== null && remainingMs <= 0;
              const tokenExpiringSoon =
                remainingMs !== null && !tokenExpired && remainingMs < EXPIRY_WARNING_MS;
              const sessionRemainingMs = sessionExpiresAt !== null ? sessionExpiresAt - now : null;
              const sessionExpired = sessionRemainingMs !== null && sessionRemainingMs <= 0;

              return (
                <>
                  {showTokenExpiry && remainingMs !== null && expiryTimeLabel !== null ? (
                    <span
                      className={cn(
                        "text-[11px]",
                        tokenExpired
                          ? "text-destructive"
                          : tokenExpiringSoon
                            ? "text-amber-600"
                            : "text-muted-foreground",
                      )}
                    >
                      {tokenExpired
                        ? `Token expired at ${expiryTimeLabel}`
                        : `Token expires in ${formatDuration(remainingMs)} (at ${expiryTimeLabel})`}
                    </span>
                  ) : null}
                  {showSession && sessionRemainingMs !== null && sessionTimeLabel !== null ? (
                    <span
                      className={cn(
                        "text-[11px]",
                        sessionExpired ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {sessionExpired
                        ? `Sign in expired at ${sessionTimeLabel}`
                        : `Sign in again in ${formatDuration(
                            sessionRemainingMs,
                          )} (at ${sessionTimeLabel})`}
                    </span>
                  ) : null}
                </>
              );
            }}
          </Ticker>
          {showRoles && roles.length > 0 ? (
            <span className="mt-1 flex flex-wrap gap-1">
              {roles.map((role) => (
                <span
                  key={role}
                  className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-primary"
                >
                  {role}
                </span>
              ))}
            </span>
          ) : null}
        </div>

        {signingOut ? (
          <span
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground"
            role="status"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Signing out…
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void logout()}
            className="ml-auto inline-flex items-center rounded-md border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Sign out
          </button>
        )}
      </div>
    );
  }

  const message = status === "error" && error ? error.message : "Not signed in";

  return (
    <div
      className={cn(
        "flex flex-col gap-2 text-sm text-foreground",
        variant === "card" && "rounded-lg border border-border bg-card p-4",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <ShieldCheck className="h-4 w-4" />
        <span>{message}</span>
      </div>
      {options.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => void login(option.id)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <LogIn className="h-3.5 w-3.5" />
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Remaining lifetime below this turns the token-expiry line orange. */
const EXPIRY_WARNING_MS = 10 * 60 * 1000;

/** Keycloak built-in realm roles that are never worth showing as badges. */
const BUILT_IN_ROLES = new Set(["offline_access", "uma_authorization"]);

/** Drops the built-in roles (`default-roles-<realm>`, `offline_access`, …). */
function isMeaningfulRole(role: string): boolean {
  return !BUILT_IN_ROLES.has(role) && !role.startsWith("default-roles-");
}

/** Compact remaining lifetime, e.g. `1h 05m 03s`, `4m 12s` or `9s`. */
function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}

/**
 * Re-renders its children once a second with the current time, so the countdowns
 * stay accurate while only this subtree re-renders — the profile around it
 * (avatar, roles, …) is left alone. It is mounted only while the profile is
 * shown, so no timer runs for an anonymous user.
 */
function Ticker({ children }: { children: (now: number) => ReactNode }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // setState from a timer callback, not synchronously in the effect.
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  return <>{children(now)}</>;
}
