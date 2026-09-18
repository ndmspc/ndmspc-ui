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
