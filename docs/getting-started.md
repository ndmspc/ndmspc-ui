# Getting started

## Requirements

- Node.js 24 (the CI image is `node:24`)
- A running `ndmspc-server` (or the hosted service at <https://ndmspc.cern.ch>) for the room views

## Run the demo app

```bash
git clone https://gitlab.com/ndmspc/ndmspc-ui.git
cd ndmspc-ui
npm ci
npm run dev
```

`npm run dev` serves the demo app from `src/app/` with hot reload.

## Configure Keycloak (optional)

Create `.env.local` in the project root:

```ini
VITE_KEYCLOAK_URL="http://keycloak.127.0.0.1.nip.io:8008"
VITE_KEYCLOAK_REALM="ndmspc-dev"
VITE_KEYCLOAK_CLIENT="ndmspc-dev-client"
```

The demo derives its auth configuration from `.env.local`; the library itself reads no environment
variables and takes its configuration as props (see [Authentication](guides/auth.md)).

## Environment variables (demo app)

| Variable                                          | Effect                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| `VITE_NDMSPC_SERVICES`                            | Comma-separated views to mount, e.g. `room,tools` (default) or `rooms,room,tools` |
| `VITE_NDMSPC_ROOM_URL`                            | Router URL; empty = the UI's own origin                                           |
| `VITE_NDMSPC_ROOM_ADMINS`                         | Emails/user names shown the admin view                                            |
| `VITE_NDMSPC_ANONYMOUS_USER`                      | Identity claimed while nobody is signed in                                        |
| `VITE_NDMSPC_TOUR_ENABLED`                        | Offer the guided tour (default on)                                                |
| `VITE_NDMSPC_TOUR_FORCE`                          | Show the tour on every load                                                       |
| `VITE_NDMSPC_ROOM_LINK_ENABLED`                   | Handle `?room=&token=&access=` links (default on)                                 |
| `VITE_KEYCLOAK_*`                                 | Keycloak realm/client                                                             |
| `VITE_KEYCLOAK_IDPS`                              | Brokered providers as `alias                                                      | Label,alias | Label` |
| `VITE_CERN_OIDC_ISSUER` / `VITE_CERN_OIDC_CLIENT` | Direct CERN SSO                                                                   |
| `VITE_X509_PROBE_URL`                             | X509 probe endpoint                                                               |

## Build

```bash
npm run build          # library → dist/
npm run build:app      # demo app → dist/
npm run build:page     # servable page → page-dist/
npm run fmt            # oxfmt
npm run lint           # oxlint
npm test               # vitest
```

The library build also runs `tsc -b` and the CSS check; `fmt:check`, `lint`, `test`, `build` and
`build:app` are the CI gate.

## Next

- [Authentication](guides/auth.md)
- [Rooms](guides/rooms.md)
- [Tour and help](guides/tour.md)
