/**
 * NDMSPC UI — `NdmspcUserInfo`.
 *
 * Displays the current authentication state: a loading placeholder while the
 * service initializes, the user profile once authenticated, and one sign-in
 * action per configured option otherwise.
 *
 * Must be rendered inside `NdmspcAuthProvider`.
 */
import { Loader2, LogIn, ShieldCheck } from "lucide-react";

import { useNdmspcAuth } from "../../react/useNdmspcAuth";
import { cn } from "../../utils";
import { rememberSignIn } from "../NdmspcLogin/remember";
import {
  displayNameOf,
  expiryTone,
  expiryToneClass,
  formatDuration,
  meaningfulRoles,
} from "../common/profile";
import { Ticker, UserAvatar } from "../common/userParts";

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
    const roles = meaningfulRoles(profile);
    const displayName = displayNameOf(profile);
    const providerLabel =
      options.find((option) => option.providerId === providerId)?.label ?? providerId;
    const expiryTimeLabel =
      tokenExpiresAt !== null ? new Date(tokenExpiresAt).toLocaleTimeString() : null;
    const sessionTimeLabel =
      sessionExpiresAt !== null ? new Date(sessionExpiresAt).toLocaleTimeString() : null;

    return (
      <div className={containerClass}>
        <UserAvatar profile={profile} className="h-9 w-9" />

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
              const sessionRemainingMs = sessionExpiresAt !== null ? sessionExpiresAt - now : null;
              const sessionExpired = sessionRemainingMs !== null && sessionRemainingMs <= 0;

              return (
                <>
                  {showTokenExpiry && remainingMs !== null && expiryTimeLabel !== null ? (
                    <span className={cn("text-[11px]", expiryToneClass(expiryTone(remainingMs)))}>
                      {expiryTone(remainingMs) === "expired"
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
            onClick={() => {
              // Signing out forgets the remembered sign-in, or the next load would sign straight back
              // in.
              rememberSignIn("");
              void logout();
            }}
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
