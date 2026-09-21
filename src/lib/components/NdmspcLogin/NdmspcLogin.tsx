/**
 * NDMSPC UI — `NdmspcLogin`.
 *
 * Full-viewport sign-in gate: lists the configured sign-in options while
 * anonymous and renders its children once the user is authenticated. Must be
 * rendered inside `NdmspcAuthProvider`.
 */
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import type { NdmspcAuthKind } from "../../auth/types";
import { useNdmspcAuth } from "../../react/useNdmspcAuth";
import { cn } from "../../utils";
import { NdmspcUserInfo } from "../NdmspcUserInfo";

export interface NdmspcLoginProps {
  /** Content shown once the user is authenticated. */
  children?: ReactNode;
  /** Heading shown on the sign-in card. Defaults to `"NDMSPC"`. */
  title?: string;
  /** Sub-heading shown on the sign-in card. */
  description?: string;
  className?: string;
}

const KIND_ICONS: Record<NdmspcAuthKind, typeof KeyRound> = {
  keycloak: KeyRound,
  oidc: KeyRound,
  x509: ShieldCheck,
};

export default function NdmspcLogin({
  children,
  title = "NDMSPC",
  description = "Sign in to continue.",
  className,
}: NdmspcLoginProps) {
  const { status, error, options, login } = useNdmspcAuth();

  // "signing-out" still counts as signed in: the profile stays on screen (with a
  // spinner in NdmspcUserInfo) until the provider round-trip finishes, instead of
  // flashing the sign-in card mid-flight.
  if (status === "authenticated" || status === "signing-out") {
    return (
      <div className={cn("flex h-full w-full flex-col", className)}>
        <header className="flex shrink-0 items-center justify-end border-b border-border px-4 py-2">
          <NdmspcUserInfo />
        </header>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    );
  }

  const isBusy = status === "initializing" || status === "authenticating";
  const busyLabel = status === "authenticating" ? "Signing in…" : "Checking session…";
  const hasX509 = options.some((option) => option.kind === "x509");

  return (
    <div
      className={cn("flex h-full w-full items-center justify-center bg-background p-4", className)}
    >
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-1 text-center">
          <ShieldCheck className="mb-1 h-8 w-8 text-primary" />
          <h1 className="text-lg font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>

        {isBusy ? (
          <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{busyLabel}</span>
          </div>
        ) : options.length > 0 ? (
          <div className="flex flex-col gap-2">
            {options.map((option) => {
              const Icon = KIND_ICONS[option.kind];
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => void login(option.id)}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Icon className="h-4 w-4" />
                  Sign in with {option.label}
                </button>
              );
            })}
            {hasX509 ? (
              <p className="text-center text-[11px] text-muted-foreground">
                X.509 uses the client certificate loaded in your browser and must be served over
                HTTPS.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            No authentication method is configured.
          </p>
        )}

        {error ? (
          <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive">
            {error.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
