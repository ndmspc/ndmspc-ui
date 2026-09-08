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
