# Authentication

The library ships a modular authentication layer: Keycloak (including brokered identity providers),
direct OIDC, and X509 client certificates. The parts are independent.

| Export                                  | Use                                                      |
| --------------------------------------- | -------------------------------------------------------- |
| `NdmspcAuthService`                     | Framework-agnostic service; `getState()` / `subscribe()` |
| `NdmspcAuthProvider`, `useNdmspcAuth()` | React bindings; the hook exposes `options` and state     |
| `NdmspcLogin`                           | Full-page sign-in gate listing the configured options    |
| `NdmspcUserInfo`                        | Current user / sign-in actions                           |

The library reads **no** environment variables; the application passes the configuration in.

```tsx
import { NdmspcAuthProvider, NdmspcLogin } from "@ndmspc/ndmspc-ui";

<NdmspcAuthProvider
  config={{
    providers: [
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
      {
        id: "cern",
        label: "CERN",
        kind: "oidc",
        issuer: "https://auth.cern.ch/auth/realms/cern",
        clientId: "ndmspc-ui",
      },
      { id: "x509", label: "X.509", kind: "x509", probeUrl: "https://host/api/auth/x509" },
    ],
  }}
>
  <NdmspcLogin />
</NdmspcAuthProvider>;
```

## Behaviour

- `init()` performs **no** automatic redirect (`keycloak.onLoad` is unset). Opt in with
  `"check-sso"` or `"login-required"`.
- A direct-OIDC redirect completes automatically on `?code=` / `?state=` — direct providers use the
  query string, Keycloak uses the fragment, so the two never interfere.
- X509 is probed on load only when `x509.autoProbe` is set.

## WebSocket authentication

When the server runs with OIDC, every WebSocket must authenticate before traffic:

1. the client connects to `/ws/root.websocket` and sends
   `{"event":"authenticate","token":"<access-token>"}` as the first frame;
2. the server replies `{"event":"authenticated",...}`, then sends `welcome`, `clients` and heartbeats;
3. on token refresh the client re-authenticates on the same connection (the refreshed token must keep
   the same JWT `sub`).

This is implemented in `src/lib/room/NdmspcWsClient.ts`. A short grace period distinguishes an
anonymous server (which sends `welcome` immediately) from an auth-enabled one.

Provider setup — Keycloak brokering, CERN SSO, Google, x509 — is documented in
[`src/lib/auth/README.md`](https://gitlab.com/ndmspc/ndmspc-ui/-/blob/develop/src/lib/auth/README.md).
