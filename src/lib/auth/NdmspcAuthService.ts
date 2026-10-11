/**
 * NDMSPC UI — framework-agnostic authentication service.
 *
 * Composes the Keycloak, direct-OIDC and x509 adapters behind a single snapshot
 * store (subscribe / getState), so it can drive React via `useSyncExternalStore`
 * or be consumed from plain JavaScript. Configuration is supplied by the caller;
 * no environment variables are read here.
 */
import { hideBootSplash, showBootSplash } from "../boot/bootSplash";
import { KeycloakAdapter, type KeycloakAdapterHandlers } from "./keycloakAdapter";
import { OidcAdapter, type NdmspcOidcSession } from "./oidcAdapter";
import { authOptionsFromProviders } from "./options";
import type {
  NdmspcAuthConfig,
  NdmspcAuthError,
  NdmspcAuthErrorCode,
  NdmspcAuthKind,
  NdmspcAuthListener,
  NdmspcAuthOption,
  NdmspcAuthState,
  NdmspcAuthStatus,
  NdmspcKeycloakProvider,
} from "./types";
import { createAuthError, toAuthError } from "./utils";
import { X509Adapter } from "./x509Adapter";

/** How often the access token is checked and refreshed while authenticated. */
const REFRESH_INTERVAL_MS = 60_000;
/** Refresh the token when it expires within this many seconds. */
const REFRESH_MIN_VALIDITY_S = 60;

const INITIAL_STATE: NdmspcAuthState = Object.freeze({
  status: "unconfigured",
  kind: null,
  providerId: null,
  profile: null,
  token: null,
  tokenExpiresAt: null,
  sessionExpiresAt: null,
  error: null,
});

/** Keycloak clients are shared by every provider using the same server/realm/client. */
function keycloakClientKey(provider: NdmspcKeycloakProvider): string {
  return `${provider.url}|${provider.realm}|${provider.clientId}`;
}

export class NdmspcAuthService {
  private options: NdmspcAuthOption[] = [];
  private readonly keycloakAdapters = new Map<string, KeycloakAdapter>();
  private readonly keycloakProviderKey = new Map<string, string>();
  private readonly oidcAdapters = new Map<string, OidcAdapter>();
  private readonly x509Adapters = new Map<string, X509Adapter>();
  private readonly refreshTokens = new Map<string, string>();
  private snapshot: NdmspcAuthState = INITIAL_STATE;
  private readonly listeners = new Set<NdmspcAuthListener>();
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  constructor(config?: NdmspcAuthConfig) {
    if (config) this.configure(config);
  }

  /**
   * (Re)configures the service. Called by the React provider when the config
   * changes; safe to call before {@link NdmspcAuthService.init}.
   */
  configure(config: NdmspcAuthConfig): void {
    this.stopRefreshLoop();
    this.keycloakAdapters.clear();
    this.keycloakProviderKey.clear();
    this.oidcAdapters.clear();
    this.x509Adapters.clear();
    this.refreshTokens.clear();

    // Register one adapter per provider; the sign-in options the UI shows are a
    // pure projection of the configuration (see authOptionsFromProviders), so a
    // provider can keep working while offering no button (e.g. a Keycloak
    // provider with `localLogin: false` but brokered identity providers).
    for (const provider of config.providers) {
      if (provider.kind === "keycloak") {
        const clientKey = keycloakClientKey(provider);
        if (!this.keycloakAdapters.has(clientKey)) {
          this.keycloakAdapters.set(clientKey, new KeycloakAdapter(provider));
        }
        this.keycloakProviderKey.set(provider.id, clientKey);
      } else if (provider.kind === "oidc") {
        this.oidcAdapters.set(provider.id, new OidcAdapter(provider));
      } else {
        this.x509Adapters.set(provider.id, new X509Adapter(provider));
      }
    }

    const options = authOptionsFromProviders(config.providers);
    this.options = options;

    // Handlers are registered per adapter, so a refresh can carry the session
    // expiry of the client that refreshed.
    for (const adapter of this.keycloakAdapters.values()) {
      const handlers: KeycloakAdapterHandlers = {
        onTokenRefresh: (token, expiresAt) => {
          this.setState({
            token,
            tokenExpiresAt: expiresAt,
            sessionExpiresAt: adapter.getSessionExpiresAt(),
          });
        },
        onTokenExpired: () => {
          void this.refreshToken();
        },
        onLogout: () => {
          this.reset();
        },
      };
      adapter.setHandlers(handlers);
    }

    this.initialized = false;
    // Also notifies subscribers that the option list changed.
    this.setState(options.length === 0 ? { status: "unconfigured" } : {});
  }

  /** The flat list of sign-in options derived from the configured providers. */
  getOptions = (): NdmspcAuthOption[] => this.options;

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcAuthState => this.snapshot;

  /** Subscribes to state changes; returns an unsubscribe function. */
  subscribe = (listener: NdmspcAuthListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Releases the refresh timer and drops all listeners. */
  dispose(): void {
    this.stopRefreshLoop();
    this.listeners.clear();
  }

  /** Whether a provider with this id is configured. */
  hasProvider = (providerId: string): boolean => {
    return (
      this.keycloakProviderKey.has(providerId) ||
      this.oidcAdapters.has(providerId) ||
      this.x509Adapters.has(providerId)
    );
  };

  getToken = (): string | null => this.snapshot.token;

  getTokenExpiresAt = (): number | null => this.snapshot.tokenExpiresAt;

  /** `Authorization` header when a token is held; empty for x509. */
  getAuthHeaders = (): Record<string, string> => {
    return this.snapshot.token ? { Authorization: `Bearer ${this.snapshot.token}` } : {};
  };

  /**
   * Resolves the initial authentication state: completes a pending direct-OIDC
   * redirect, otherwise reuses an existing Keycloak session, and finally probes
   * x509 providers with `autoProbe` enabled.
   */
  init = async (): Promise<NdmspcAuthState> => {
    try {
      return await this.runInit();
    } finally {
      // Whatever the outcome, the startup wait is over. The boot splash covered
      // it, including the label a redirect stored before reloading the page.
      hideBootSplash();
    }
  };

  private async runInit(): Promise<NdmspcAuthState> {
    if (this.initialized) return this.snapshot;
    this.initialized = true;

    if (this.options.length === 0) {
      this.setState({ status: "unconfigured" });
      return this.snapshot;
    }

    this.setState({ status: "initializing", error: null });

    // 1. A direct-OIDC redirect (query `code`/`state`) takes priority; handling
    //    it first strips those params so Keycloak's init sees a clean URL.
    for (const adapter of this.oidcAdapters.values()) {
      // A leftover `iss` (or an orphaned code from a lost flow) is dropped either way; a live callback
      // is left for `completeRedirect`, which strips it as it consumes it.
      adapter.cleanUrl();
      if (!adapter.hasPendingRedirect()) continue;
      try {
        const session = await adapter.completeRedirect();
        if (session !== null) {
          this.applyOidcSession(adapter.providerId, session);
          return this.snapshot;
        }
      } catch (error) {
        this.reset("anonymous", toAuthError(error, adapter.providerId, "oidc"));
        return this.snapshot;
      }
    }

    // 2. Reuse an existing Keycloak session (never forces a redirect).
    for (const adapter of this.keycloakAdapters.values()) {
      const authenticated = await adapter.init();
      if (authenticated) {
        await this.applyKeycloakSession(adapter);
        return this.snapshot;
      }
    }

    // 3. Silent x509 probe, only where explicitly opted in.
    for (const adapter of this.x509Adapters.values()) {
      if (!adapter.autoProbe) continue;
      if (await this.tryX509(adapter)) return this.snapshot;
    }

    this.setState({
      status: "anonymous",
      kind: null,
      providerId: null,
      profile: null,
      token: null,
      tokenExpiresAt: null,
      sessionExpiresAt: null,
    });
    return this.snapshot;
  }

  /** Starts authentication with the given option (defaults to the first one). */
  login = async (optionId?: string): Promise<void> => {
    const option = this.resolveOption(optionId);
    if (option === null) {
      this.fail("not_configured", "No authentication provider is configured.", null, null);
      return;
    }

    this.setState({
      status: "authenticating",
      kind: option.kind,
      providerId: option.providerId,
      error: null,
    });

    if (option.kind === "keycloak") {
      const adapter = this.keycloakAdapterFor(option.providerId);
      if (adapter === null) {
        this.fail("not_configured", "Keycloak is not configured.", option.providerId, "keycloak");
        return;
      }
      try {
        // Check the server before redirecting: a redirect into a dead host (or a
        // gateway that does not know the realm) leaves the user on an error page.
        const probe = await adapter.probe();
        if (!probe.reachable) {
          this.fail(
            "provider_unavailable",
            `Keycloak is not reachable at ${adapter.url}.`,
            option.providerId,
            "keycloak",
          );
          return;
        }
        if (probe.status !== null && probe.status >= 400) {
          this.fail(
            "provider_unavailable",
            `Keycloak answered ${probe.status} for realm "${adapter.realm}" at ${adapter.url}.`,
            option.providerId,
            "keycloak",
          );
          return;
        }
        showBootSplash("Signing in…", { persist: true });
        await adapter.login({ idpHint: option.idpHint });
        // Success redirects the page; the reload re-runs init().
      } catch (error) {
        this.reset("error", toAuthError(error, option.providerId, "keycloak"));
      }
      return;
    }

    if (option.kind === "oidc") {
      const adapter = this.oidcAdapters.get(option.providerId) ?? null;
      if (adapter === null) {
        this.fail("not_configured", "OIDC is not configured.", option.providerId, "oidc");
        return;
      }
      try {
        showBootSplash("Signing in…", { persist: true });
        await adapter.beginLogin();
        // Success redirects the page; the reload completes the flow.
      } catch (error) {
        this.reset("error", toAuthError(error, option.providerId, "oidc"));
      }
      return;
    }

    const x509 = this.x509Adapters.get(option.providerId) ?? null;
    if (x509 === null) {
      this.fail("not_configured", "x509 is not configured.", option.providerId, "x509");
      return;
    }
    if (!(await this.tryX509(x509))) {
      this.setState({ status: "anonymous" });
    }
  };

  /** Signs out of the active provider (redirecting where it supports it). */
  logout = async (): Promise<void> => {
    const { providerId, kind } = this.snapshot;

    if (providerId !== null) {
      this.refreshTokens.delete(providerId);
    }

    // Keep the profile on screen while the provider is contacted, so the UI can
    // show progress instead of flashing the sign-in card. reset() below ends it.
    this.stopRefreshLoop();
    this.setState({ status: "signing-out", error: null });

    if (kind === "keycloak" && providerId !== null) {
      const adapter = this.keycloakAdapterFor(providerId);
      if (adapter?.isAuthenticated() === true) {
        // Only redirect when the server can serve the end-session page; otherwise
        // sign out locally instead of bouncing the browser onto an error page.
        const probe = await adapter.probe();
        if (probe.reachable && (probe.status === null || probe.status < 400)) {
          try {
            showBootSplash("Signing out…", { persist: true });
            await adapter.logout();
            return; // Redirects; the reload re-runs init().
          } catch {
            // Fall through to a local reset.
          }
        } else {
          this.reset(
            "anonymous",
            createAuthError(
              "provider_unavailable",
              "Signed out locally; the authentication service was not reachable.",
              providerId,
              "keycloak",
              true,
            ),
          );
          return;
        }
      }
    }

    if (kind === "oidc" && providerId !== null) {
      const adapter = this.oidcAdapters.get(providerId);
      if (adapter !== undefined) {
        try {
          // Without end-session there is no reload, so no intent is recorded.
          if (adapter.redirectsOnLogout) showBootSplash("Signing out…", { persist: true });
          await adapter.logout();
        } catch {
          // Fall through to a local reset.
        }
      }
    }

    this.reset();
  };

  /** Refreshes the access token if it is about to expire, returning it. */
  ensureFreshToken = async (
    minValiditySeconds: number = REFRESH_MIN_VALIDITY_S,
  ): Promise<string | null> => {
    const { providerId, kind } = this.snapshot;
    if (providerId === null) return null;

    if (kind === "keycloak") {
      const adapter = this.keycloakAdapterFor(providerId);
      if (adapter === null || !adapter.isAuthenticated()) return null;
      try {
        await adapter.updateToken(minValiditySeconds);
        this.syncKeycloak(adapter);
        return this.snapshot.token;
      } catch (error) {
        throw toAuthError(error, providerId, "keycloak");
      }
    }

    if (kind === "oidc") {
      const adapter = this.oidcAdapters.get(providerId);
      const refreshToken = this.refreshTokens.get(providerId);
      if (adapter === undefined || refreshToken === undefined) return this.snapshot.token;
      const session = await adapter.refresh(refreshToken);
      if (session !== null) {
        this.applyOidcSession(providerId, session);
        return session.token;
      }
    }

    return this.snapshot.token;
  };

  private resolveOption(optionId?: string): NdmspcAuthOption | null {
    if (optionId === undefined) return this.options[0] ?? null;
    return this.options.find((option) => option.id === optionId) ?? null;
  }

  private keycloakAdapterFor(providerId: string): KeycloakAdapter | null {
    const clientKey = this.keycloakProviderKey.get(providerId);
    if (clientKey === undefined) return null;
    return this.keycloakAdapters.get(clientKey) ?? null;
  }

  private async applyKeycloakSession(adapter: KeycloakAdapter): Promise<void> {
    let profile = null;
    try {
      profile = await adapter.loadProfile();
    } catch {
      profile = null;
    }

    this.setState({
      status: "authenticated",
      kind: "keycloak",
      providerId: adapter.providerId,
      profile,
      token: adapter.getToken(),
      tokenExpiresAt: adapter.getTokenExpiresAt(),
      sessionExpiresAt: adapter.getSessionExpiresAt(),
      error: null,
    });
    this.startRefreshLoop();
  }

  private applyOidcSession(providerId: string, session: NdmspcOidcSession): void {
    if (session.refreshToken !== null) {
      this.refreshTokens.set(providerId, session.refreshToken);
    }
    this.setState({
      status: "authenticated",
      kind: "oidc",
      providerId,
      profile: session.profile,
      token: session.token,
      tokenExpiresAt: session.expiresAt,
      sessionExpiresAt: session.sessionExpiresAt,
      error: null,
    });
    this.startRefreshLoop();
  }

  /**
   * Attempts an x509 probe. Returns `true` when a certificate was accepted and
   * the state now holds an authenticated profile.
   */
  private async tryX509(adapter: X509Adapter): Promise<boolean> {
    try {
      const profile = await adapter.probe();
      if (profile === null) return false;
      this.setState({
        status: "authenticated",
        kind: "x509",
        providerId: adapter.providerId,
        profile,
        token: null,
        tokenExpiresAt: null,
        sessionExpiresAt: null,
        error: null,
      });
      return true;
    } catch (error) {
      this.setState({
        status: "anonymous",
        kind: null,
        providerId: null,
        profile: null,
        token: null,
        tokenExpiresAt: null,
        sessionExpiresAt: null,
        error: toAuthError(error, adapter.providerId, "x509"),
      });
      return false;
    }
  }

  private async refreshToken(): Promise<void> {
    const { providerId, kind } = this.snapshot;
    if (providerId === null) return;

    try {
      if (kind === "keycloak") {
        const adapter = this.keycloakAdapterFor(providerId);
        if (adapter === null || !adapter.isAuthenticated()) return;
        await adapter.updateToken(REFRESH_MIN_VALIDITY_S);
        this.syncKeycloak(adapter);
        return;
      }
      if (kind === "oidc") {
        const adapter = this.oidcAdapters.get(providerId);
        const refreshTokenValue = this.refreshTokens.get(providerId);
        if (adapter === undefined || refreshTokenValue === undefined) return;
        const session = await adapter.refresh(refreshTokenValue);
        if (session !== null) this.applyOidcSession(providerId, session);
      }
    } catch {
      this.stopRefreshLoop();
      this.reset(
        "error",
        createAuthError(
          "token_expired",
          "Your session expired. Please sign in again.",
          providerId,
          kind,
          true,
        ),
      );
    }
  }

  private syncKeycloak(adapter: KeycloakAdapter): void {
    this.setState({
      token: adapter.getToken(),
      tokenExpiresAt: adapter.getTokenExpiresAt(),
      sessionExpiresAt: adapter.getSessionExpiresAt(),
    });
  }

  private startRefreshLoop(): void {
    this.stopRefreshLoop();
    this.refreshTimer = setInterval(() => {
      void this.refreshToken();
    }, REFRESH_INTERVAL_MS);
  }

  private stopRefreshLoop(): void {
    if (this.refreshTimer !== null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  /** Records an error and returns the service to the anonymous state. */
  private fail(
    code: NdmspcAuthErrorCode,
    message: string,
    providerId: string | null,
    kind: NdmspcAuthKind | null,
  ): void {
    this.setState({
      status: "anonymous",
      kind: null,
      providerId: null,
      profile: null,
      token: null,
      tokenExpiresAt: null,
      sessionExpiresAt: null,
      error: createAuthError(code, message, providerId, kind),
    });
  }

  private reset(
    status: NdmspcAuthStatus = "anonymous",
    error: NdmspcAuthError | null = null,
  ): void {
    this.stopRefreshLoop();
    // Also covers a sign-in that failed before redirecting: the splash was shown
    // optimistically and would otherwise stay up.
    hideBootSplash();
    this.setState({
      status,
      kind: null,
      providerId: null,
      profile: null,
      token: null,
      tokenExpiresAt: null,
      sessionExpiresAt: null,
      error,
    });
  }

  private setState(patch: Partial<NdmspcAuthState>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...patch });
    for (const listener of this.listeners) listener();
  }
}
