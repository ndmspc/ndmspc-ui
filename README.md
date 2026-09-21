# ndmspc ui

## Setup keycloak

Create file `.env.local` in the project root with the following content:

```
VITE_KEYCLOAK_URL="http://keycloak.127.0.0.1.nip.io:8008"
VITE_KEYCLOAK_REALM="ndmspc-dev"
VITE_KEYCLOAK_CLIENT="ndmspc-dev-client"
```

## WebSocket authentication

When the NDMSPC server is started with OIDC/Keycloak authentication enabled
(`NDMSPC_OIDC_ISSUER` / `NDMSPC_OIDC_AUDIENCE`, see the server `http/README.md`),
each WebSocket connection must authenticate before it can exchange traffic:

1. the UI connects to `/ws/root.websocket` and immediately sends
   `{"event": "authenticate", "token": "<keycloak-access-token>"}` as the first frame;
2. the server replies `{"event": "authenticated", ...}` and only then sends
   `welcome`, `clients`, heartbeats and starts honouring API request/reply messages;
3. when the Keycloak token is refreshed, the UI re-authenticates on the same
   connection (the refreshed token must keep the same JWT `sub`).

This handshake is implemented in `src/lib/wsAuthManager.ts`. A short grace
period distinguishes anonymous servers (they send `welcome` immediately) from
auth-enabled ones (they stay silent until authenticated), so servers started
without Keycloak keep working with no code change. When a server demands
sign-in and no valid session exists, the UI shows a **Sign in to connect**
action and starts the Keycloak login flow.

## Library authentication

`@ndmspc/ndmspc-ui` ships a modular authentication layer supporting Keycloak
(including **brokered** identity providers), **direct OIDC** providers and x509
client certificates. The parts can be imported independently:

- `NdmspcAuthService` — framework-agnostic service, usable without React via
  `getState()` / `subscribe()`.
- `NdmspcAuthProvider` + `useNdmspcAuth()` — React bindings; the hook exposes
  `options` (the sign-in choices) alongside the state.
- `NdmspcLogin` — full-page sign-in gate that lists the configured options.
- `NdmspcUserInfo` — component that renders the current user / sign-in actions.
- `NdmspcApp` — the Next app shell; pass it an `auth` config to gate it behind
  `NdmspcLogin`.

The library reads **no** environment variables; the application passes its
configuration in. Provider setup (Keycloak brokering, direct CERN SSO, Google,
x509) is documented in [`src/lib/auth/README.md`](src/lib/auth/README.md).

```tsx
import { NdmspcAuthProvider, NdmspcLogin } from "@ndmspc/ndmspc-ui";

<NdmspcAuthProvider
  config={{
    providers: [
      // Official ndmspc Keycloak. `identityProviders` are IdPs already brokered
      // in the realm; each becomes an extra button (kc_idp_hint) and still
      // yields a token issued by this Keycloak.
      {
        id: "ndmspc",
        label: "NDMSPC",
        kind: "keycloak",
        url: "http://keycloak.127.0.0.1.sslip.io:8009",
        realm: "ndmspc-dev",
        clientId: "ndmspc-dev-client",
        identityProviders: [
          { alias: "cern", label: "CERN" },
          { alias: "google", label: "Google" },
        ],
      },
      // Direct OIDC (e.g. CERN SSO), bypassing the broker. The code→token
      // exchange happens in the browser, so the client must allow CORS for this
      // app's origin.
      {
        id: "cern",
        label: "CERN",
        kind: "oidc",
        issuer: "https://auth.cern.ch/auth/realms/cern",
        clientId: "ndmspc-ui",
      },
      // x509: an HTTPS endpoint that requires the client certificate.
      { id: "x509", label: "X.509", kind: "x509", probeUrl: "https://host/api/auth/x509" },
    ],
  }}
>
  <NdmspcLogin />
</NdmspcAuthProvider>;
```

`init()` performs **no** automatic redirect (`keycloak.onLoad` is unset), so the
user signs in explicitly. Set `keycloak.onLoad` to `"check-sso"` (add
`silentCheckSsoRedirectUri` to avoid a full redirect) or `"login-required"` to
opt into automatic SSO. x509 is probed on load only when `x509.autoProbe` is
set. A direct-OIDC redirect is completed automatically when the browser returns
with a `?code=` / `?state=` callback — direct providers use the URL **query**
while Keycloak uses the **fragment**, so the two never interfere.

In this repo the demo derives that config from `.env.local`: `VITE_KEYCLOAK_*`
plus `VITE_KEYCLOAK_IDPS="cern|CERN,google|Google"` for brokered buttons, direct
CERN via `VITE_CERN_OIDC_ISSUER` / `VITE_CERN_OIDC_CLIENT` (optional
`VITE_CERN_OIDC_TOKEN_ENDPOINT` to route the exchange through a proxy), and
`VITE_X509_PROBE_URL`. The Next view (`NdmspcApp`) is gated behind
`NdmspcLogin`, and Keycloak in the legacy `src/app_old` app is disabled so only
one `keycloak-js` client owns the OAuth redirect.

## Install dependencies

```bash
npm install
```

## Run development server

```bash
npm run dev
```

## Prebuilt page (release artifact)

`npm run build` produces the publishable **library** (`dist/ndmspc-ui.es.js`,
`dist/ndmspc-ui.css`, `dist/index.d.ts`) but no page. The servable page
(`index.html` + `assets/`) is built separately:

```bash
npm run build:page   # -> page-dist/ (index.html, assets/, vite.svg)
```

On every git tag the `build-page` job builds this page, tars it, and uploads it
to the Generic Package Registry under the tag; the `release-page` job then
attaches it to the tag's GitLab Release. ndmspc's CMake consumes it instead of
running the npm builds, from the stable URL:

```
https://gitlab.com/ndmspc/ndmspc-ui/-/releases/<tag>/downloads/ndmspc-ui-page.tar.gz
```

That URL redirects to the package it was built from, which is downloadable
directly if you prefer:

```
https://gitlab.com/api/v4/projects/ndmspc%2Fndmspc-ui/packages/generic/ndmspc-ui-page/<tag>/ndmspc-ui-page.tar.gz
```

(use `permalink/latest` in place of `<tag>` to always follow the newest release)

For a rolling development pointer, every build of `main` is published by the
`release-next` job to a single over-writable `next` slot in the Generic Package
Registry, so the URL always serves the latest `main` page:

```
https://gitlab.com/api/v4/projects/ndmspc%2Fndmspc-ui/packages/generic/ndmspc-ui-page/next/ndmspc-ui-page.tar.gz
```

Point `_ui_url` above at that URL instead of the release downloads path to track
`main` (substitute the numeric project id for `ndmspc%2Fndmspc-ui` if you prefer).

The archive extracts to a ready-to-serve web root (`index.html` + `assets/`).
A minimal CMake consumption looks like:

```cmake
set(NDMSPC_UI_TAG "v1.0.0" CACHE STRING "ndmspc-ui release tag")

set(_ui_url
  "https://gitlab.com/ndmspc/ndmspc-ui/-/releases/${NDMSPC_UI_TAG}/downloads/ndmspc-ui-page.tar.gz")
set(_ui_archive "${CMAKE_BINARY_DIR}/ndmspc-ui-page.tar.gz")
set(_ui_dir     "${CMAKE_BINARY_DIR}/ndmspc-ui-page")

file(DOWNLOAD "${_ui_url}" "${_ui_archive}" SHOW_PROGRESS STATUS _dl_status TLS_VERIFY ON)
list(GET _dl_status 0 _dl_code)
if(NOT _dl_code EQUAL 0)
  message(FATAL_ERROR "Failed to download ndmspc-ui page from ${_ui_url}: ${_dl_status}")
endif()

file(MAKE_DIRECTORY "${_ui_dir}")
execute_process(
  COMMAND ${CMAKE_COMMAND} -E tar xzf "${_ui_archive}"
  WORKING_DIRECTORY "${_ui_dir}"
  RESULT_VARIABLE _untar)
if(NOT _untar EQUAL 0)
  message(FATAL_ERROR "Failed to extract ndmspc-ui page")
endif()

install(DIRECTORY "${_ui_dir}/" DESTINATION <web-root>)
```
