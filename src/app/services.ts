/**
 * NDMSPC UI (demo app) — what this build offers.
 *
 * `VITE_NDMSPC_SERVICES` is one comma-separated list of the views this build
 * serves; each becomes a tab in `NdmspcAppSwitch`. The order is the tab order,
 * and the first entry is what loads first.
 *
 *   legacy       "Legacy" — the app under `app_old`, the original demo page
 *   rooms        "Current" — the room-management view (`NdmspcApp` rooted on rooms)
 *   room         "Room"  — the single-room view (`NdmspcApp`, `roomsEnabled={false}`)
 *   tools        "Tools" — the tool panel on its own, over its own websocket
 *   tools:http   "Tools" — the same panel against the room's MCP endpoint over HTTP
 *   pad          "Pad"   — the viewport: one pad, a tab per renderer kind (self-contained)
 *
 * Nothing set, or nothing recognised, falls back to `room,tools`: the single-room
 * view and its tool panel, which is what the app is for. The legacy app is off
 * unless the list names it.
 */
import { buildNdmspcAuthConfig, NdmspcAuthService } from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";

import { servicesFromEnv } from "./serviceList";
import type { NdmspcService } from "./serviceList";

export { servicesFromEnv } from "./serviceList";
export type { NdmspcService, NdmspcServiceKey } from "./serviceList";

/** The views this build offers, in tab order. Never empty. */
export const SERVICES: readonly NdmspcService[] = servicesFromEnv(env("VITE_NDMSPC_SERVICES"));

/**
 * Authentication, from the environment — see the README in `src/lib/auth` for
 * which variables fill it in. Module-level so the reference is stable: the
 * service is only reconfigured when the object actually changes.
 */
const AUTH_CONFIG = buildNdmspcAuthConfig({
  keycloakUrl: env("VITE_KEYCLOAK_URL"),
  keycloakRealm: env("VITE_KEYCLOAK_REALM"),
  keycloakClientId: env("VITE_KEYCLOAK_CLIENT"),
  keycloakIdentityProviders: env("VITE_KEYCLOAK_IDPS"),
  keycloakLoginMode: env("VITE_KEYCLOAK_LOGIN_MODE"),
  oidcIssuer: env("VITE_CERN_OIDC_ISSUER"),
  oidcClientId: env("VITE_CERN_OIDC_CLIENT"),
  oidcTokenEndpoint: env("VITE_CERN_OIDC_TOKEN_ENDPOINT"),
  x509ProbeUrl: env("VITE_X509_PROBE_URL"),
});

/**
 * One auth service for the whole app. Every view is handed it, so the tabs share
 * a single signed-in session (and one token refresh) instead of each starting
 * its own.
 */
export const AUTH_SERVICE =
  AUTH_CONFIG === undefined ? undefined : new NdmspcAuthService(AUTH_CONFIG);
