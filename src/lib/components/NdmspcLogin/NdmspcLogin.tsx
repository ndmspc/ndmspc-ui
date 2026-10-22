/**
 * NDMSPC UI — `NdmspcLogin`.
 *
 * Full-viewport sign-in gate: lists the configured sign-in options while
 * anonymous and renders its children once the user is authenticated. Must be
 * rendered inside `NdmspcAuthProvider`.
 */
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { NdmspcAuthKind } from "../../auth/types";
import { useNdmspcAuth } from "../../react/useNdmspcAuth";
import { cn } from "../../utils";
import NdmspcStats from "../NdmspcStats";
import { NdmspcUserInfo } from "../NdmspcUserInfo";
import { rememberedSignIn, rememberEnabled, rememberSignIn, setRememberEnabled } from "./remember";

export interface NdmspcLoginProps {
  /** Content shown once the user is authenticated. */
  children?: ReactNode;
  /** Heading shown on the sign-in card. Defaults to `"NDMSPC"`. */
  title?: string;
  /** Sub-heading shown on the sign-in card. */
  description?: string;
  /**
   * Sign the user in without waiting for a click. Defaults to `false`. It acts
   * only when there is one sign-in option to take - with several, choosing one is
   * the user's, so the card is shown instead. The login is attempted once.
   */
  autoLogin?: boolean;
  /**
   * What the automatic sign-in is for, when the caller wants it attempted once per
   * session rather than once per page load (e.g. the room link being opened). Given
   * one, the attempt is remembered in `sessionStorage`, so a provider round-trip
   * that comes back unsigned-in does not send the browser out again and again.
   */
  autoLoginKey?: string;
  /**
   * Show the signed-in user in the gate's own header. Defaults to `true`. An app that renders its own
   * toolbar (the app bar) sets it `false`, so the user appears in one place rather than two.
   */
  showUserInfo?: boolean;
  /**
   * Room router base URL. Given, the gate shows the deployment's aggregate usage above the card,
   * read anonymously - the landing page's numbers before anybody signs in.
   */
  statsBaseUrl?: string;
  /** Seconds between usage refreshes. Defaults to the statistics pane's own interval. */
  statsRefreshSeconds?: number;
  className?: string;
}

const KIND_ICONS: Record<NdmspcAuthKind, typeof KeyRound> = {
  keycloak: KeyRound,
  oidc: KeyRound,
  x509: ShieldCheck,
};

/** The session key remembering which `autoLoginKey` has already been tried. */
const AUTO_LOGIN_KEY = "ndmspc:autologin";

/** Whether `key` has not been tried yet this session; remembers it when it has not. */
function claimAutoLogin(key: string): boolean {
  try {
    if (sessionStorage.getItem(AUTO_LOGIN_KEY) === key) return false;
    sessionStorage.setItem(AUTO_LOGIN_KEY, key);
  } catch {
    // Storage unavailable: try once per mount rather than never.
  }
  return true;
}

export default function NdmspcLogin({
  children,
  title = "NDMSPC",
  description = "Sign in to continue.",
  autoLogin = false,
  autoLoginKey,
  showUserInfo = true,
  statsBaseUrl,
  statsRefreshSeconds,
  className,
}: NdmspcLoginProps) {
  const { status, error, options, login } = useNdmspcAuth();
  /** Whether the automatic sign-in has started; this mount tries it once. */
  const autoLoginStarted = useRef(false);

  // "anonymous" is the only state that means "nobody is signed in and nothing is
  // on the way": initializing still has a session to find, and authenticating is
  // already signing in. A single option is the case where signing in is not a
  // choice the user has to make.
  useEffect(() => {
    if (!autoLogin || autoLoginStarted.current) return;
    if (status !== "anonymous" || options.length !== 1) return;
    if (autoLoginKey !== undefined && !claimAutoLogin(autoLoginKey)) return;
    autoLoginStarted.current = true;
    void login();
  }, [autoLogin, autoLoginKey, status, options, login]);

  // The sign-in the user asked to repeat. Tried once per page load: with a provider whose session is
  // still good (a direct-OIDC one, whose SSO cookie lives at the provider) this comes straight back,
  // so a reload - the version notice's, or a link - costs no click. "anonymous" only, so a session
  // on its way or already found is not pre-empted.
  const remembered = useRef(rememberedSignIn());
  const rememberedTried = useRef(false);
  useEffect(() => {
    if (rememberedTried.current || !rememberEnabled()) return;
    if (remembered.current === "") return;
    if (status !== "anonymous") return;
    const option = options.find((one) => one.id === remembered.current);
    if (option === undefined) return;
    rememberedTried.current = true;
    void login(option.id);
  }, [status, options, login]);

  /** Whether to remember the choice made now, so the next visit signs in by itself. On by default;
   *  clearing it (or signing out) forgets the choice. */
  const [remember, setRemember] = useState(() => rememberEnabled());
  /** Signs in with the chosen option, remembering it when asked. */
  const signIn = (id: string) => {
    rememberSignIn(remember ? id : "");
    void login(id);
  };

  // "signing-out" still counts as signed in: the profile stays on screen (with a
  // spinner in NdmspcUserInfo) until the provider round-trip finishes, instead of
  // flashing the sign-in card mid-flight.
  if (status === "authenticated" || status === "signing-out") {
    return (
      <div className={cn("flex h-full w-full flex-col", className)}>
        {showUserInfo ? (
          <header className="flex shrink-0 items-center justify-end border-b border-border px-4 py-2">
            <NdmspcUserInfo />
          </header>
        ) : null}
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    );
  }

  const isBusy = status === "initializing" || status === "authenticating";
  const busyLabel = status === "authenticating" ? "Signing in…" : "Checking session…";
  const hasX509 = options.some((option) => option.kind === "x509");

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-4 bg-background p-4",
        className,
      )}
    >
      {statsBaseUrl !== undefined ? (
        <div className="w-full max-w-3xl">
          <NdmspcStats
            variant="strip"
            public
            baseUrl={statsBaseUrl}
            {...(statsRefreshSeconds === undefined ? {} : { refreshSeconds: statsRefreshSeconds })}
          />
        </div>
      ) : null}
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
                  onClick={() => signIn(option.id)}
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
            {/* Signing in on the next visit: with a provider this deployment trusts, the browser is
                sent to it and comes straight back, so a reload costs no click. Off, the card asks
                every time. */}
            <label
              className="mt-1 flex cursor-pointer items-center justify-center gap-1.5 text-[11px] text-muted-foreground"
              title="Keep this choice and sign in with it as this app loads — off, the card asks every time"
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={remember}
                onChange={(event) => {
                  setRemember(event.target.checked);
                  setRememberEnabled(event.target.checked);
                }}
              />
              Sign in automatically next time
            </label>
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
