/**
 * NDMSPC UI — authentication types.
 *
 * Shared, framework-agnostic types for `NdmspcAuthService`, exported from the
 * library barrel so consumers can type both the core service and the React
 * bindings without reaching into internal modules.
 */

/** Authentication mechanism behind a provider. */
export type NdmspcAuthKind = "keycloak" | "oidc" | "x509";

/** Fields every provider config shares. */
export interface NdmspcAuthProviderBase {
  /** Unique id, e.g. `"ndmspc"`, `"cern"`, `"x509"`. */
  id: string;
  /** Label shown on the sign-in button. */
  label: string;
}

/** A brokered identity provider offered by a Keycloak provider. */
export interface NdmspcIdentityProvider {
  /** Keycloak IdP alias, passed as `kc_idp_hint`. */
  alias: string;
  /** Label shown on the sign-in button. */
  label: string;
}

/**
 * Keycloak provider (OpenID Connect).
 *
 * Brokered identity providers (CERN, Google, …) are configured inside the realm
 * and exposed here as extra options; each one deep-links with `kc_idp_hint`, so
 * every brokered login still yields a token from *this* Keycloak. The library
 * reads no environment variables — the consuming app passes these explicitly.
 */
export interface NdmspcKeycloakProvider extends NdmspcAuthProviderBase {
  kind: "keycloak";
  /** Base URL of the Keycloak server, e.g. `https://keycloak.example.org`. */
  url: string;
  /** Realm name, e.g. `ndmspc-dev`. */
  realm: string;
  /** Client id, e.g. `ndmspc-dev-client`. */
  clientId: string;
  /**
   * `keycloak-js` init `onLoad` mode. By default **no** `onLoad` action is
   * performed, so a page load never redirects to Keycloak — the user signs in
   * explicitly via `login()`. Set `"check-sso"` (silent SSO check; without
   * `silentCheckSsoRedirectUri` it falls back to a full `prompt=none` redirect)
   * or `"login-required"` to opt into automatic behaviour.
   */
  onLoad?: "check-sso" | "login-required";
  /** Brokered IdPs, each becoming an additional sign-in option. */
  identityProviders?: NdmspcIdentityProvider[];
  /**
   * Which sign-in buttons this provider offers:
   * - `"broker"` — only the brokered identity providers,
   * - `"local"` — the realm's own login only,
   * - `"both"` — the realm's own login plus every brokered IdP.
   *
   * When unset the provider prefers brokering: `"broker"` if any
   * `identityProviders` are configured, otherwise `"local"` (so a provider is
   * never left without a sign-in button).
   */
  loginMode?: "both" | "local" | "broker";
}

/**
 * Direct OIDC provider (e.g. CERN SSO) reached without a broker.
 *
 * Uses an authorization-code + PKCE flow: the browser is sent to
 * `authorizationEndpoint`, and on return the code is exchanged at
 * `tokenEndpoint` **from the browser**, so the provider must allow CORS for the
 * registered redirect origin.
 */
export interface NdmspcOidcProvider extends NdmspcAuthProviderBase {
  kind: "oidc";
  /** Issuer URL; discovery is fetched from `<issuer>/.well-known/openid-configuration`. */
  issuer: string;
  clientId: string;
  /** Redirect URI; defaults to the current origin + pathname. */
  redirectUri?: string;
  /** Space-delimited scopes. Defaults to `"openid profile email"`. */
  scope?: string;
  /** Endpoint overrides — set these to skip discovery or route via a proxy. */
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  userinfoEndpoint?: string;
  endSessionEndpoint?: string;
  /** Extra authorization-request parameters (e.g. CERN's `resource`). */
  extraAuthParams?: Record<string, string>;
  /**
   * RP-initiated logout. Defaults to `false`: signing out only clears the local
   * session, so the provider session survives and the next sign-in is silent.
   * Set `true` to also call the provider's end-session endpoint (single sign-out
   * — the user must then authenticate again on the next sign-in).
   */
  endSession?: boolean;
}

/**
 * x509 client-certificate provider.
 *
 * Browsers perform the mutual-TLS handshake themselves — JavaScript cannot read
 * the client certificate. The service therefore authenticates by requesting an
 * HTTPS endpoint that *requires* the certificate: the browser presents the
 * loaded certificate and the endpoint replies with its identity as JSON.
 */
export interface NdmspcX509Provider extends NdmspcAuthProviderBase {
  kind: "x509";
  /** HTTPS endpoint guarded by client-certificate (mTLS) authentication. */
  probeUrl: string;
  /** HTTP method used for the probe. Defaults to `"GET"`. */
  method?: "GET" | "POST";
  /** Probe during `init()`. Defaults to `false` so a page load never pops the picker. */
  autoProbe?: boolean;
  /** Probe timeout in milliseconds. Defaults to `8000`. */
  timeoutMs?: number;
  /**
   * Response header carrying the authenticated identity — the ndmspc mTLS front
   * door sets `X-NDMSPC-User`. Defaults to `"X-NDMSPC-User"`; set it to `""` to
   * map the JSON body instead. The server must expose the header
   * (`Access-Control-Expose-Headers`) for a cross-origin page to read it.
   */
  identityHeader?: string;
  /**
   * `fetch` credentials mode. Defaults to `"omit"`: mTLS needs no cookies, and
   * `omit` stays valid when the server answers with
   * `Access-Control-Allow-Origin: *`.
   */
  credentials?: RequestCredentials;
  /** Maps the probe's JSON response to profile claims. */
  mapProfile?: (raw: unknown) => NdmspcUserProfileClaims;
}

/** A configured authentication provider. */
export type NdmspcAuthProviderConfig =
  | NdmspcKeycloakProvider
  | NdmspcOidcProvider
  | NdmspcX509Provider;

/** Full authentication configuration. */
export interface NdmspcAuthConfig {
  /** Providers, in the order they should be offered. */
  providers: NdmspcAuthProviderConfig[];
}

/** A flat, renderable sign-in choice (a Keycloak provider plus one per brokered IdP). */
export interface NdmspcAuthOption {
  /** Unique id, e.g. `"ndmspc"`, `"ndmspc:cern"`, `"cern"`, `"x509"`. */
  id: string;
  label: string;
  kind: NdmspcAuthKind;
  /** Id of the base provider this option belongs to. */
  providerId: string;
  /** For Keycloak: the brokered IdP alias to hint. */
  idpHint?: string;
}

/** Profile fields a mapper must supply; `providerId`/`kind` are added by the adapter. */
export type NdmspcUserProfileClaims = Omit<NdmspcUserProfile, "providerId" | "kind">;

/** Normalized user profile, regardless of the authentication method. */
export interface NdmspcUserProfile {
  /** Stable identity: Keycloak `sub`, OIDC `sub`, or the certificate subject/DN. */
  id: string;
  /** Short handle, e.g. `preferred_username` or certificate `CN`. */
  username?: string;
  /** Display name. */
  name?: string;
  email?: string;
  emailVerified?: boolean;
  /** Avatar URL (`picture` claim), when available. */
  avatarUrl?: string;
  /** Realm/client roles, when available. */
  roles?: string[];
  /** Group memberships, when available. */
  groups?: string[];
  /** Id of the provider that authenticated this profile. */
  providerId: string;
  /** Mechanism used. */
  kind: NdmspcAuthKind;
  /** Raw claims (Keycloak/OIDC) or probe response (x509) for advanced display. */
  raw?: Record<string, unknown>;
}

/** Lifecycle status of the authentication service. */
export type NdmspcAuthStatus =
  | "unconfigured"
  | "initializing"
  | "anonymous"
  | "authenticating"
  | "authenticated"
  /** Sign-out requested; the provider round-trip is in flight. */
  | "signing-out"
  | "error";

/** Machine-readable reason a {@link NdmspcAuthError} was produced. */
export type NdmspcAuthErrorCode =
  | "not_configured"
  | "provider_unavailable"
  | "no_certificate"
  | "login_failed"
  | "token_expired";

/** An authentication failure surfaced to the UI. */
export interface NdmspcAuthError {
  code: NdmspcAuthErrorCode;
  message: string;
  providerId: string | null;
  kind: NdmspcAuthKind | null;
  /** Whether retrying the operation could plausibly succeed. */
  retryable: boolean;
}

/** Immutable snapshot returned by {@link NdmspcAuthService.getState}. */
export interface NdmspcAuthState {
  status: NdmspcAuthStatus;
  kind: NdmspcAuthKind | null;
  providerId: string | null;
  profile: NdmspcUserProfile | null;
  /** Access token; `null` for x509 (mTLS is handled by the browser). */
  token: string | null;
  /** Token expiry as a Unix epoch in milliseconds; `null` when unknown. */
  tokenExpiresAt: number | null;
  /**
   * When the session has to be re-authenticated (Unix epoch in milliseconds):
   * the refresh token's expiry, which the provider rotates on refresh and bounds
   * by the SSO session. `null` when the provider does not expose one (x509, or an
   * opaque refresh token).
   */
  sessionExpiresAt: number | null;
  error: NdmspcAuthError | null;
}

/** Listener invoked whenever the authentication state changes. */
export type NdmspcAuthListener = () => void;
