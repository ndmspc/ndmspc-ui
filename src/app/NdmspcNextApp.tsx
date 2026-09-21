import { buildNdmspcAuthConfig, NdmspcApp } from "@/lib";

/**
 * The Next app with authentication wired up.
 *
 * Everything auth-related lives here — the env-derived config (the library reads
 * no env itself) and the provider + login gate that `NdmspcApp` applies around
 * its content — so `NdmspcAppSwitch` only has to switch between the apps.
 *
 * Module-level so the config reference is stable: the provider only reconfigures
 * when the object actually changes.
 */
const AUTH_CONFIG = buildNdmspcAuthConfig({
  keycloakUrl: import.meta.env.VITE_KEYCLOAK_URL,
  keycloakRealm: import.meta.env.VITE_KEYCLOAK_REALM,
  keycloakClientId: import.meta.env.VITE_KEYCLOAK_CLIENT,
  keycloakIdentityProviders: import.meta.env.VITE_KEYCLOAK_IDPS,
  keycloakLoginMode: import.meta.env.VITE_KEYCLOAK_LOGIN_MODE,
  oidcIssuer: import.meta.env.VITE_CERN_OIDC_ISSUER,
  oidcClientId: import.meta.env.VITE_CERN_OIDC_CLIENT,
  oidcTokenEndpoint: import.meta.env.VITE_CERN_OIDC_TOKEN_ENDPOINT,
  x509ProbeUrl: import.meta.env.VITE_X509_PROBE_URL,
});

export default function NdmspcNextApp() {
  return <NdmspcApp auth={AUTH_CONFIG} />;
}
