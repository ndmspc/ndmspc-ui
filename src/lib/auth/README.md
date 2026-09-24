# Authentication (`src/lib/auth`)

Reusable authentication layer for the NDMSPC UI library. It supports three kinds
of provider, all driven by one config:

- **Keycloak** — including **brokered** identity providers (CERN, Google, …).
- **Direct OIDC** — go straight to a provider (e.g. CERN SSO), bypassing the broker.
- **x509** — client certificates via a mutual-TLS probe.

## Files

| File                   | Purpose                                                              |
| ---------------------- | -------------------------------------------------------------------- |
| `NdmspcAuthService.ts` | Framework-agnostic service: provider registry + snapshot store.      |
| `keycloakAdapter.ts`   | `keycloak-js` wrapper (`idpHint` for brokered IdPs).                 |
| `oidcAdapter.ts`       | Direct OIDC: authorization code + PKCE, browser-direct exchange.     |
| `x509Adapter.ts`       | mTLS probe against an endpoint that requires the client certificate. |
| `pkce.ts`              | Web Crypto / base64url / JWT helpers.                                |
| `types.ts`             | Public types. `utils.ts` — internal helpers.                         |

React bindings are in `../react`, the UI in `../components/NdmspcLogin` and
`../components/NdmspcUserInfo`.

## Concepts

Providers are declared in `NdmspcAuthConfig.providers`; each has an `id`, a
`label` and a `kind` (`"keycloak" | "oidc" | "x509"`). The service derives a flat
list of sign-in options — `login(optionId)` starts the chosen one.

- **Brokered** (`kind: "keycloak"` + `identityProviders`): the user picks CERN /
  Google on the Keycloak login page. Every token is issued by _your_ Keycloak,
  and the provider's client secret lives in Keycloak — never in the browser.
- **Direct** (`kind: "oidc"`): the browser goes straight to the provider. This
  requires a **public client with PKCE**; there is deliberately **no client
  secret** in the app (anything in a `VITE_*` variable is inlined into the
  shipped bundle, so a secret there is not secret).

## 1. Keycloak client for the SPA

In the realm that hosts your app client (e.g. `ndmspc-dev-client`):

- **Valid redirect URIs**: `http://localhost:5173/*` (dev) plus your production
  origin.
- **Web origins**: `http://localhost:5173` (or `+`) — required for the browser's
  XHR/CORS calls to the token and userinfo endpoints.
- **Client authentication**: off (public SPA), Standard flow with PKCE.

Then configure the provider:

```ts
{
  id: "ndmspc",
  label: "NDMSPC",
  kind: "keycloak",
  url: "http://keycloak.127.0.0.1.sslip.io:8009",
  realm: "ndmspc-dev",
  clientId: "ndmspc-dev-client",
  // Which buttons this provider offers: "broker" (only the brokered identity
  // providers below), "local" (the realm's own login) or "both". Unset defaults
  // to "broker" when identity providers are configured, "local" otherwise.
  // loginMode: "both",
}
```

`buildNdmspcAuthConfig` reads the same switch from `keycloakLoginMode` /
`VITE_KEYCLOAK_LOGIN_MODE`; unrecognised or unset values leave the provider's own
default in place (brokering when identity providers are configured, the realm
login otherwise). `authOptionsFromProviders(config.providers)` returns the
resulting button list if you need it outside the components.

## 2. Broker CERN and Google (recommended for Google)

Keycloak Admin console → your realm → **Identity providers**.

**CERN** — Add provider → _OpenID Connect v1.0_:

- Alias: `cern`
- Authorization URL: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/auth`
- Token URL: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/token`
- Client ID / Client Secret: from a CERN SSO client you register for Keycloak.
  This secret stays in Keycloak.
- Default scopes: `openid profile email` (add `groups` / `roles` if you want
  group/role claims).
- Enable **Trust Email** if CERN has verified the address.

**Google** — Add provider → _Google_, pasting a Google OAuth client id/secret
created in the Google Cloud Console (again stored in Keycloak).

Expose them as buttons by adding `identityProviders` to the Keycloak provider:

```ts
{
  id: "ndmspc", label: "NDMSPC", kind: "keycloak",
  url: "http://keycloak.127.0.0.1.sslip.io:8009", realm: "ndmspc-dev",
  clientId: "ndmspc-dev-client",
  identityProviders: [
    { alias: "cern", label: "CERN" },
    { alias: "google", label: "Google" },
  ],
}
```

Each button signs in with `kc_idp_hint=<alias>`. Tokens are still issued by your
Keycloak, so the ndmspc backend needs no change.

## 3. Direct CERN SSO (bypass the broker)

Issuer: `https://auth.cern.ch/auth/realms/cern` (verified endpoints):

- authorization: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/auth`
- token: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/token`
- userinfo: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/userinfo`
- end session: `https://auth.cern.ch/auth/realms/cern/protocol/openid-connect/logout`

Steps:

1. Register an OIDC client at CERN SSO with **Client authentication off**
   (public) and Standard flow + PKCE. Add the redirect URI
   (`http://localhost:5173/`) and the web origin.
2. Configure the provider:

```ts
{
  id: "cern",
  label: "CERN",
  kind: "oidc",
  issuer: "https://auth.cern.ch/auth/realms/cern", // discovery fills the endpoints
  clientId: "ndmspc-ui",
  // scope: "openid profile email groups",          // add groups/roles claims
  // extraAuthParams: { audience: "ndmspc-ui" },    // if your CERN client needs an audience
}
```

Notes:

- CERN's discovery metadata lists only secret-based
  `token_endpoint_auth_methods_supported`, but Keycloak still accepts **public**
  clients (no secret) with PKCE — that is what a browser SPA uses.
- If CERN insists on a confidential client, do **not** put the secret in the UI:
  point `tokenEndpoint` at your backend and add the secret there.
- Optional endpoint overrides (`authorizationEndpoint`, `tokenEndpoint`,
  `userinfoEndpoint`, `endSessionEndpoint`) skip discovery entirely.
- Sign-out is **local only** by default: the local session is cleared while the
  CERN session survives, so signing in again is silent. Set `endSession: true`
  for single sign-out — the `id_token` is then sent as `id_token_hint` so CERN
  logs out immediately (no confirmation page); that path also needs the
  post-logout redirect URI registered on the client.

## 4. Direct Google

Google's discovery (`https://accounts.google.com/.well-known/openid-configuration`)
advertises only `client_secret_post` / `client_secret_basic` — there is **no
`none`**, i.e. its token endpoint expects client authentication. A purely
browser-direct exchange would therefore need a secret, which must not live in the
SPA. Two options:

- **Broker through Keycloak** (recommended) — see section 2.
- **Backend proxy**: set
  `tokenEndpoint: "https://your-backend/auth/google/token"`, where the backend
  appends the secret and forwards to `https://oauth2.googleapis.com/token`.

Google endpoints (issuer `https://accounts.google.com`): authorization
`https://accounts.google.com/o/oauth2/v2/auth`, token
`https://oauth2.googleapis.com/token`, userinfo
`https://openidconnect.googleapis.com/v1/userinfo`. Google has no end-session
endpoint, so signing out only clears local state.

## 5. x509

```ts
{
  id: "x509",
  label: "X.509 certificate",
  kind: "x509",
  probeUrl: "https://localhost:8444/api/state",
}
```

Must be HTTPS. The browser presents the loaded certificate during the TLS
handshake — JavaScript never sees it — and the identity comes back either in a
response header or in the JSON body:

- **`identityHeader`** (default `"X-Ndmspc-User"`) is the header the ndmspc mTLS front
  door sets on every `/api/*` response; the value becomes the profile id/username.
  Set it to `""` to map the body only.
- **`mapProfile`** maps the JSON body when no identity header is present (default
  mapper reads `sub|id|subject|dn`, `cn`, `preferred_username|username|uid`, `email`,
  `roles`, `groups`).
- **`credentials`** (default `"omit"`) — mTLS needs no cookies; `omit` also stays valid
  against `Access-Control-Allow-Origin: *`, which rejects credentialed requests.
- **`autoProbe`** (default `false`) probes on load; leave it off so a page load never
  pops the browser's certificate picker, and authenticate on an explicit
  `login("x509")`.

For a cross-origin page the server must allow it **and** expose the identity header:

```
Access-Control-Allow-Origin: <your origin>
Access-Control-Expose-Headers: X-Ndmspc-User, X-Ndmspc-Subject
```

The ndmspc server does this when started with `--x509-cors <origins>`; the ndmspc example
`http/examples/x509-mtls/` (`run-browser.sh`) sets it up end to end. Note that a
browser-facing TLS server certificate must be trusted by the browser and carry
`serverAuth`/SAN — a grid _user_ certificate is the **client** certificate here.

Outcomes: `401`/`403` means no certificate was presented (anonymous); a cancelled
certificate picker (or a failed TLS handshake) surfaces as `no_certificate`.

## 6. Demo environment mapping

The env→config mapping is part of the library: **`buildNdmspcAuthConfig`**. The
library still reads no env itself — pass your own values and it returns an
`NdmspcAuthConfig` (or `undefined` when none of the providers is configured):

```ts
import { buildNdmspcAuthConfig } from "@ndmspc/ndmspc-ui";

const auth = buildNdmspcAuthConfig({
  keycloakUrl: import.meta.env.VITE_KEYCLOAK_URL,
  keycloakRealm: import.meta.env.VITE_KEYCLOAK_REALM,
  keycloakClientId: import.meta.env.VITE_KEYCLOAK_CLIENT,
  keycloakIdentityProviders: import.meta.env.VITE_KEYCLOAK_IDPS, // "cern|CERN,google|Google"
  oidcIssuer: import.meta.env.VITE_CERN_OIDC_ISSUER, // direct OIDC
  oidcClientId: import.meta.env.VITE_CERN_OIDC_CLIENT,
  oidcTokenEndpoint: import.meta.env.VITE_CERN_OIDC_TOKEN_ENDPOINT,
  x509ProbeUrl: import.meta.env.VITE_X509_PROBE_URL,
});
```

`src/app/services.ts` uses exactly that with `.env.local` (one `NdmspcAuthService` built from
it is shared by every view in `src/app/ServiceViews.tsx`). It reads the values through
`src/lib/utils/runtimeEnv.ts`, which prefers a value the serving deployment injected into the
page (`window.__NDMSPC_ENV__`) over the build-time one — see the note at the top of
`.env.example`.

| Variable                         | Provider                                         |
| -------------------------------- | ------------------------------------------------ |
| `VITE_KEYCLOAK_URL/REALM/CLIENT` | Keycloak client                                  |
| `VITE_KEYCLOAK_IDPS`             | `"cern\|CERN,google\|Google"` → brokered options |
| `VITE_CERN_OIDC_ISSUER/CLIENT`   | Direct CERN OIDC                                 |
| `VITE_CERN_OIDC_TOKEN_ENDPOINT`  | Optional proxy for the exchange                  |
| `VITE_X509_PROBE_URL`            | x509 probe endpoint                              |

Changing `.env.local` requires a `npm run dev` restart.

## Gotchas

- **Never** put a client secret in a `VITE_*` variable — it ships in the bundle.
- `redirectUri` must exactly match a registered URI; the default is
  `window.location.origin + pathname`.
- The provider's token and userinfo endpoints must answer CORS for your origin
  (browser-direct flow).
- A secure context (HTTPS or `localhost`) is required — `crypto.subtle` is used
  for PKCE.
- Backend trust: brokered tokens come from **your** Keycloak (no change needed);
  direct tokens come from CERN/Google, so the server must trust those issuers
  (multi-issuer/JWKS) and the WebSocket auth handshake must accept them.
- Keycloak delivers its callback in the URL **fragment**; direct OIDC uses the
  **query** — the two flows do not interfere.
- `state` and `nonce` are verified and PKCE (`S256`) is always used. Tokens live
  in memory only; `sessionStorage` holds just the transient PKCE flow.
