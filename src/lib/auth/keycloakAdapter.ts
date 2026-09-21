/**
 * NDMSPC UI — Keycloak (OpenID Connect) adapter.
 *
 * Thin, state-syncing wrapper around `keycloak-js`. Ports the load-once /
 * timeout / token-refresh behaviour proven by the legacy
 * `src/app_old/hooks/useAuth.tsx`, but takes its configuration from the caller
 * instead of `import.meta.env`.
 */
import Keycloak, { type KeycloakInitOptions, type KeycloakTokenParsed } from "keycloak-js";

import type { NdmspcKeycloakProvider, NdmspcUserProfile } from "./types";
import { asString, isRecord, toStringArray } from "./utils";

/** Budget for the initial `init()` that only checks an existing SSO session. */
const INIT_TIMEOUT_MS = 3_000;
/** Longer budget for a first `init()` that may redirect to the login page. */
const LOGIN_TIMEOUT_MS = 8_000;
/** Budget for the pre-redirect reachability probe. */
const PROBE_TIMEOUT_MS = 3_000;

/** What {@link KeycloakAdapter.probe} found. */
export interface KeycloakProbeResult {
  /** Whether the server answered at all. */
  reachable: boolean;
  /** Status of the realm discovery document, when the server let us read it. */
  status: number | null;
}

/** Callbacks the owning service registers to mirror token lifecycle changes. */
export interface KeycloakAdapterHandlers {
  onTokenRefresh?: (token: string | null, expiresAt: number | null) => void;
  onTokenExpired?: () => void;
  onLogout?: () => void;
}

/** Options for {@link KeycloakAdapter.login}. */
export interface KeycloakLoginOptions {
  /** Brokered IdP alias passed as `kc_idp_hint`. */
  idpHint?: string;
}

export class KeycloakAdapter {
  private readonly config: NdmspcKeycloakProvider;
  private readonly client: Keycloak;
  private handlers: KeycloakAdapterHandlers = {};
  private initPromise: Promise<boolean> | null = null;

  constructor(config: NdmspcKeycloakProvider) {
    this.config = config;
    this.client = new Keycloak({
      url: config.url,
      realm: config.realm,
      clientId: config.clientId,
    });

    this.client.onAuthRefreshSuccess = () => {
      this.handlers.onTokenRefresh?.(this.getToken(), this.getTokenExpiresAt());
    };
    this.client.onTokenExpired = () => {
      this.handlers.onTokenExpired?.();
    };
    this.client.onAuthLogout = () => {
      this.handlers.onLogout?.();
    };
  }

  /** Id of the provider this adapter belongs to. */
  get providerId(): string {
    return this.config.id;
  }

  /** Configured base URL of the Keycloak server. */
  get url(): string {
    return this.config.url;
  }

  /** Configured realm name. */
  get realm(): string {
    return this.config.realm;
  }

  /**
   * Cheap reachability probe to run before redirecting the browser: a redirect to
   * a dead (or mis-routed) server leaves the user on a browser or gateway error
   * page with no way back into the app.
   *
   * Two steps, so an unreachable host and a missing realm can be told apart while
   * still tolerating servers that do not answer CORS:
   * 1. a `no-cors` HEAD on the base URL — any answer means the host is up;
   * 2. the realm's discovery document, whose status is readable when the server
   *    allows CORS (`200` the realm exists, `404` it does not).
   *
   * @returns `reachable: false` when nothing answered; `status` when readable.
   */
  async probe(): Promise<KeycloakProbeResult> {
    try {
      await fetch(this.config.url, {
        method: "HEAD",
        mode: "no-cors",
        credentials: "omit",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
    } catch {
      return { reachable: false, status: null };
    }

    const discoveryUrl = `${this.config.url.replace(/\/$/, "")}/realms/${this.config.realm}/.well-known/openid-configuration`;
    try {
      const response = await fetch(discoveryUrl, {
        headers: { Accept: "application/json" },
        credentials: "omit",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      return { reachable: true, status: response.status };
    } catch {
      // Reachable, but the status is not readable (CORS): assume it is fine.
      return { reachable: true, status: null };
    }
  }

  setHandlers(handlers: KeycloakAdapterHandlers): void {
    this.handlers = handlers;
  }

  isInitialized(): boolean {
    return this.client.didInitialize;
  }

  isAuthenticated(): boolean {
    return Boolean(this.client.authenticated);
  }

  getToken(): string | null {
    return this.client.token ?? null;
  }

  getTokenExpiresAt(): number | null {
    const exp = this.client.tokenParsed?.exp;
    return typeof exp === "number" ? exp * 1000 : null;
  }

  /**
   * When the user will have to sign in again: the refresh token's expiry. Keycloak
   * rotates the refresh token on every refresh and bounds it by the SSO session, so
   * as long as the session is being kept alive this tracks the real deadline.
   *
   * @returns epoch milliseconds, or `null` when the refresh token is unavailable
   *   or not a readable JWT.
   */
  getSessionExpiresAt(): number | null {
    const exp = this.client.refreshTokenParsed?.exp;
    return typeof exp === "number" ? exp * 1000 : null;
  }

  /**
   * Initializes the Keycloak client exactly once. `keycloak-js` forbids a
   * second `init()` on the same instance, so the promise is cached and every
   * caller shares the result. A timeout keeps a slow or unreachable server from
   * blocking the UI indefinitely.
   *
   * When neither `mode` nor `config.onLoad` is set, no `onLoad` action is
   * requested, so a page load never redirects — the user signs in explicitly.
   * This is the default; it also lets `keycloak-js` keep processing an OAuth
   * redirect response when the page reloads after `login()`.
   */
  init(mode?: "check-sso" | "login-required"): Promise<boolean> {
    if (this.client.didInitialize) {
      return Promise.resolve(this.isAuthenticated());
    }
    if (this.initPromise === null) {
      this.initPromise = this.runInit(mode ?? this.config.onLoad);
    }
    return this.initPromise;
  }

  private runInit(mode?: "check-sso" | "login-required"): Promise<boolean> {
    const timeoutMs = mode === "login-required" ? LOGIN_TIMEOUT_MS : INIT_TIMEOUT_MS;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (authenticated: boolean) => {
        if (settled) return;
        settled = true;
        resolve(authenticated);
      };

      const timer = setTimeout(() => finish(false), timeoutMs);

      const options: KeycloakInitOptions = {
        checkLoginIframe: false,
        enableLogging: true,
        ...(mode ? { onLoad: mode } : {}),
      };

      this.client
        .init(options)
        .then((authenticated) => {
          clearTimeout(timer);
          finish(Boolean(authenticated));
        })
        .catch(() => {
          clearTimeout(timer);
          finish(false);
        });
    });
  }

  /**
   * Redirects to the Keycloak login page. When the client has not been
   * initialized yet, the very first `init()` performs the redirect itself (the
   * `idpHint` cannot be carried through that path).
   */
  async login(options: KeycloakLoginOptions = {}): Promise<void> {
    if (this.client.didInitialize || this.isAuthenticated()) {
      await this.client.login(options.idpHint ? { idpHint: options.idpHint } : undefined);
      return;
    }
    await this.init("login-required");
  }

  /** Ends the Keycloak session, redirecting back to the current origin. */
  async logout(redirectUri: string = window.location.origin): Promise<void> {
    await this.client.logout({ redirectUri });
  }

  /** Refreshes the access token when it is within `minValiditySeconds` of expiry. */
  async updateToken(minValiditySeconds: number): Promise<boolean> {
    return this.client.updateToken(minValiditySeconds);
  }

  /**
   * Loads the user profile, preferring the `userinfo` endpoint and falling back
   * to the claims already present in the access token (used when the identity
   * provider is momentarily unreachable but the token is still valid).
   */
  async loadProfile(): Promise<NdmspcUserProfile | null> {
    if (!this.isAuthenticated()) return null;

    const claims: Record<string, unknown> = this.client.tokenParsed ?? {};
    let userInfo: Record<string, unknown> = {};
    try {
      const loaded = await this.client.loadUserInfo();
      if (isRecord(loaded)) userInfo = loaded;
    } catch {
      // Fall back to the token claims below.
    }

    return this.toProfile({ ...claims, ...userInfo });
  }

  /** Normalizes Keycloak claims into a {@link NdmspcUserProfile}. */
  toProfile(claims: KeycloakTokenParsed | Record<string, unknown>): NdmspcUserProfile {
    const sub = asString(claims.sub);
    const username = asString(claims.preferred_username);
    const email = asString(claims.email);
    const realmRoles = isRecord(claims.realm_access)
      ? toStringArray(claims.realm_access.roles)
      : undefined;

    return {
      id: sub ?? username ?? email ?? "keycloak-user",
      username,
      name: asString(claims.name),
      email,
      emailVerified: claims.email_verified === true,
      avatarUrl: asString(claims.picture),
      roles: realmRoles,
      groups: toStringArray(claims.groups),
      providerId: this.config.id,
      kind: "keycloak",
      raw: { ...claims },
    };
  }
}
