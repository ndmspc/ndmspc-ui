/**
 * NDMSPC UI — direct OIDC adapter (authorization code + PKCE).
 *
 * Talks to an OpenID Provider directly (e.g. CERN SSO), without a broker. The
 * browser is redirected to the provider's authorization endpoint; on return the
 * code is exchanged at the token endpoint **from the browser**, so the provider
 * must allow CORS for the registered redirect origin.
 *
 * Security: `state` and `nonce` are verified and PKCE (`S256`) is always used.
 * Tokens live only in memory; `sessionStorage` holds just the transient flow.
 */
import { createCodeVerifier, decodeJwtPayload, randomUrlSafe, sha256Base64Url } from "./pkce";
import type { NdmspcOidcProvider, NdmspcUserProfile } from "./types";
import { createAuthError, firstString, isRecord, toStringArray } from "./utils";

const FLOW_PREFIX = "ndmspc-auth:oidc:";
const DISCOVERY_PATH = "/.well-known/openid-configuration";
const DEFAULT_SCOPE = "openid profile email";
const REQUEST_TIMEOUT_MS = 15_000;

/** Resolved OIDC endpoints (from config overrides and/or discovery). */
interface OidcEndpoints {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string | null;
  endSessionEndpoint: string | null;
}

/** Transient flow state persisted between the redirect out and back. */
interface OidcFlow {
  state: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
}

/** Result of a completed or refreshed direct-OIDC login. */
export interface NdmspcOidcSession {
  profile: NdmspcUserProfile;
  token: string;
  expiresAt: number | null;
  refreshToken: string | null;
  /**
   * When the user will have to sign in again: the refresh token's `exp` when it is
   * a readable JWT, otherwise `null` (many providers use opaque refresh tokens).
   */
  sessionExpiresAt: number | null;
}

/** Parsed token-endpoint response fields. */
interface OidcTokens {
  accessToken: string;
  idToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
}

export class OidcAdapter {
  private readonly config: NdmspcOidcProvider;
  private discoveryPromise: Promise<Record<string, unknown>> | null = null;
  /** Latest id_token, kept in memory so logout can pass it as `id_token_hint`. */
  private idToken: string | null = null;

  constructor(config: NdmspcOidcProvider) {
    this.config = config;
  }

  /** Id of the provider this adapter belongs to. */
  get providerId(): string {
    return this.config.id;
  }

  /** Whether {@link logout} leaves the page (RP-initiated end-session). */
  get redirectsOnLogout(): boolean {
    return this.config.endSession === true;
  }

  /** Whether a redirect started by this adapter is coming back. */
  hasPendingRedirect(): boolean {
    if (this.readFlow() === null) return false;
    const params = new URLSearchParams(window.location.search);
    return params.has("code") || params.has("error");
  }

  /**
   * Drops one-shot params a redirect may have left in the address bar when the current URL is not a
   * callback being completed: the `iss` an authorization server adds (RFC 9207), and any `code`/
   * `state`/`error` from a redirect whose flow is gone (a reload of the callback URL, or a flow lost
   * with its storage) — none of which can be acted on any more. A live callback is left alone here;
   * {@link completeRedirect} consumes and strips it.
   */
  cleanUrl(): void {
    if (this.hasPendingRedirect()) return;
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ["code", "state", "error", "error_description", "session_state", "iss"]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, "", url.toString());
  }

  /** Redirects to the provider's authorization endpoint. */
  async beginLogin(): Promise<void> {
    const endpoints = await this.endpoints();
    const state = randomUrlSafe(16);
    const nonce = randomUrlSafe(16);
    const codeVerifier = createCodeVerifier();
    const codeChallenge = await sha256Base64Url(codeVerifier);
    const redirectUri = this.redirectUri();

    this.writeFlow({ state, nonce, codeVerifier, redirectUri });

    const params = new URLSearchParams({
      response_type: "code",
      client_id: this.config.clientId,
      redirect_uri: redirectUri,
      scope: this.config.scope ?? DEFAULT_SCOPE,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      ...(this.config.extraAuthParams ?? {}),
    });

    window.location.assign(`${endpoints.authorizationEndpoint}?${params.toString()}`);
  }

  /**
   * Completes a pending redirect: validates `state`/`nonce`, exchanges the code
   * and loads the profile.
   *
   * @returns the session, or `null` when the current URL is not a callback for
   *   this adapter.
   */
  async completeRedirect(): Promise<NdmspcOidcSession | null> {
    const flow = this.readFlow();
    if (flow === null) return null;

    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    const code = params.get("code");
    const state = params.get("state");
    if (error === null && code === null) return null;

    // One-shot: never reuse a flow, and keep the code out of the URL/history.
    this.clearFlow();
    this.stripQuery();

    if (error !== null) {
      throw createAuthError(
        "login_failed",
        params.get("error_description") ?? `Provider returned "${error}".`,
        this.config.id,
        "oidc",
        true,
      );
    }
    if (state === null || state !== flow.state) {
      throw createAuthError(
        "login_failed",
        "OIDC state mismatch; the login attempt was rejected.",
        this.config.id,
        "oidc",
      );
    }

    const tokens = await this.exchangeCode(code as string, flow);
    const idClaims = tokens.idToken !== null ? decodeJwtPayload(tokens.idToken) : null;

    if (idClaims !== null && idClaims.nonce !== undefined && idClaims.nonce !== flow.nonce) {
      throw createAuthError(
        "login_failed",
        "OIDC nonce mismatch; the login attempt was rejected.",
        this.config.id,
        "oidc",
      );
    }

    const endpoints = await this.endpoints();
    const userInfo = await this.fetchUserInfo(endpoints, tokens.accessToken);
    const claims = { ...(idClaims ?? {}), ...(userInfo ?? {}) };
    this.idToken = tokens.idToken;

    return {
      profile: this.toProfile(claims),
      token: tokens.accessToken,
      expiresAt: tokens.expiresAt,
      refreshToken: tokens.refreshToken,
      sessionExpiresAt: tokens.refreshToken === null ? null : expiryFromToken(tokens.refreshToken),
    };
  }

  /** Exchanges a refresh token for a new access token. */
  async refresh(refreshToken: string): Promise<NdmspcOidcSession | null> {
    const endpoints = await this.endpoints();
    const response = await this.postToken(endpoints, {
      grant_type: "refresh_token",
      client_id: this.config.clientId,
      refresh_token: refreshToken,
    });
    if (!response.ok) {
      throw createAuthError(
        "token_expired",
        `Token refresh failed with status ${response.status}.`,
        this.config.id,
        "oidc",
        true,
      );
    }

    const tokens = parseTokenResponse(await response.json());
    if (tokens === null) {
      throw createAuthError(
        "token_expired",
        "Token refresh response did not include an access token.",
        this.config.id,
        "oidc",
        true,
      );
    }

    const idClaims = tokens.idToken !== null ? decodeJwtPayload(tokens.idToken) : null;
    const userInfo = await this.fetchUserInfo(endpoints, tokens.accessToken);
    const claims = { ...(idClaims ?? {}), ...(userInfo ?? {}) };
    if (tokens.idToken !== null) this.idToken = tokens.idToken;

    const sessionRefreshToken = tokens.refreshToken ?? refreshToken;
    return {
      profile: this.toProfile(claims),
      token: tokens.accessToken,
      expiresAt: tokens.expiresAt,
      refreshToken: sessionRefreshToken,
      sessionExpiresAt: expiryFromToken(sessionRefreshToken),
    };
  }

  /**
   * Ends the session locally, and — only when `endSession: true` is configured —
   * also at the provider (RP-initiated logout).
   *
   * By default the local session is cleared while the provider session survives,
   * so the next sign-in can reuse it silently. When `endSession` is enabled the
   * `id_token` from the login is sent as `id_token_hint`, which makes the
   * provider log out immediately instead of showing its confirmation page.
   */
  async logout(): Promise<void> {
    this.clearFlow();

    if (this.config.endSession !== true) return;

    let endpoints: OidcEndpoints | null = null;
    try {
      endpoints = await this.endpoints();
    } catch {
      endpoints = null;
    }
    const endSession = endpoints?.endSessionEndpoint ?? null;
    if (endSession === null) return;

    const params = new URLSearchParams({
      client_id: this.config.clientId,
      post_logout_redirect_uri: this.redirectUri(),
    });
    if (this.idToken !== null) {
      params.set("id_token_hint", this.idToken);
    }
    window.location.assign(`${endSession}?${params.toString()}`);
  }

  /** Normalizes OIDC claims into a {@link NdmspcUserProfile}. */
  toProfile(claims: Record<string, unknown>): NdmspcUserProfile {
    const sub = firstString(claims, ["sub"]);
    const username = firstString(claims, [
      "preferred_username",
      "username",
      "nickname",
      "cern_upn",
    ]);
    const email = firstString(claims, ["email"]);

    return {
      id: sub ?? username ?? email ?? "oidc-user",
      username,
      name: firstString(claims, ["name", "given_name"]),
      email,
      emailVerified: claims.email_verified === true,
      avatarUrl: firstString(claims, ["picture"]),
      roles: toStringArray(claims.roles),
      groups: toStringArray(claims.groups),
      providerId: this.config.id,
      kind: "oidc",
      raw: claims,
    };
  }

  private async exchangeCode(code: string, flow: OidcFlow): Promise<OidcTokens> {
    const endpoints = await this.endpoints();
    const response = await this.postToken(endpoints, {
      grant_type: "authorization_code",
      client_id: this.config.clientId,
      code,
      redirect_uri: flow.redirectUri,
      code_verifier: flow.codeVerifier,
    });
    if (!response.ok) {
      throw createAuthError(
        "login_failed",
        `Token endpoint responded with status ${response.status}.`,
        this.config.id,
        "oidc",
        true,
      );
    }

    const tokens = parseTokenResponse(await response.json());
    if (tokens === null) {
      throw createAuthError(
        "login_failed",
        "Token response did not include an access token.",
        this.config.id,
        "oidc",
      );
    }
    return tokens;
  }

  private postToken(endpoints: OidcEndpoints, body: Record<string, string>): Promise<Response> {
    return fetch(endpoints.tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(body),
    });
  }

  private async fetchUserInfo(
    endpoints: OidcEndpoints,
    accessToken: string,
  ): Promise<Record<string, unknown> | null> {
    const url = endpoints.userinfoEndpoint;
    if (url === null) return null;
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const data: unknown = await response.json();
      return isRecord(data) ? data : null;
    } catch {
      return null;
    }
  }

  private async endpoints(): Promise<OidcEndpoints> {
    const discovery = await this.discover();
    const authorizationEndpoint =
      this.config.authorizationEndpoint ?? asString(discovery.authorization_endpoint);
    const tokenEndpoint = this.config.tokenEndpoint ?? asString(discovery.token_endpoint);

    if (!authorizationEndpoint || !tokenEndpoint) {
      throw createAuthError(
        "provider_unavailable",
        `OIDC provider "${this.config.id}" has no authorization/token endpoint configured.`,
        this.config.id,
        "oidc",
        true,
      );
    }

    return {
      authorizationEndpoint,
      tokenEndpoint,
      userinfoEndpoint:
        this.config.userinfoEndpoint ?? asString(discovery.userinfo_endpoint) ?? null,
      endSessionEndpoint:
        this.config.endSessionEndpoint ?? asString(discovery.end_session_endpoint) ?? null,
    };
  }

  private discover(): Promise<Record<string, unknown>> {
    // Both endpoints pinned in config: discovery is unnecessary.
    if (this.config.authorizationEndpoint && this.config.tokenEndpoint) {
      return Promise.resolve({});
    }
    if (this.discoveryPromise === null) {
      this.discoveryPromise = this.fetchDiscovery();
    }
    return this.discoveryPromise;
  }

  private async fetchDiscovery(): Promise<Record<string, unknown>> {
    const url = `${this.config.issuer.replace(/\/$/, "")}${DISCOVERY_PATH}`;
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(String(response.status));
      const data: unknown = await response.json();
      return isRecord(data) ? data : {};
    } catch {
      throw createAuthError(
        "provider_unavailable",
        `Could not load OIDC discovery from ${url}.`,
        this.config.id,
        "oidc",
        true,
      );
    }
  }

  private redirectUri(): string {
    return this.config.redirectUri ?? `${window.location.origin}${window.location.pathname}`;
  }

  private flowKey(): string {
    return `${FLOW_PREFIX}${this.config.id}`;
  }

  private readFlow(): OidcFlow | null {
    try {
      const raw = sessionStorage.getItem(this.flowKey());
      if (raw === null) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) return null;
      const { state, nonce, codeVerifier, redirectUri } = parsed;
      if (
        typeof state !== "string" ||
        typeof nonce !== "string" ||
        typeof codeVerifier !== "string" ||
        typeof redirectUri !== "string"
      ) {
        return null;
      }
      return { state, nonce, codeVerifier, redirectUri };
    } catch {
      return null;
    }
  }

  private writeFlow(flow: OidcFlow): void {
    try {
      sessionStorage.setItem(this.flowKey(), JSON.stringify(flow));
    } catch {
      // Storage unavailable (private mode): login will fail its state check.
    }
  }

  private clearFlow(): void {
    try {
      sessionStorage.removeItem(this.flowKey());
    } catch {
      // ignore
    }
  }

  private stripQuery(): void {
    const url = new URL(window.location.href);
    // `iss` is the authorization server's own RFC 9207 parameter, added to the redirect alongside the
    // code; like the code it is one-shot, so it is dropped here rather than left in the address bar.
    for (const key of ["code", "state", "error", "error_description", "session_state", "iss"]) {
      url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, "", url.toString());
  }
}

/** Reads a string-only endpoint field from a discovery document. */
function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Parses a token-endpoint response into the fields we need. */
function parseTokenResponse(body: unknown): OidcTokens | null {
  const record = isRecord(body) ? body : {};
  const accessToken = typeof record.access_token === "string" ? record.access_token : null;
  if (accessToken === null) return null;

  const idToken = typeof record.id_token === "string" ? record.id_token : null;
  const refreshToken = typeof record.refresh_token === "string" ? record.refresh_token : null;
  const expiresIn = typeof record.expires_in === "number" ? record.expires_in : null;

  return {
    accessToken,
    idToken,
    refreshToken,
    expiresAt: expiresIn !== null ? Date.now() + expiresIn * 1000 : expiryFromToken(accessToken),
  };
}

/** Falls back to the token's own `exp` claim when `expires_in` is absent. */
function expiryFromToken(token: string): number | null {
  const exp = decodeJwtPayload(token)?.exp;
  return typeof exp === "number" ? exp * 1000 : null;
}
