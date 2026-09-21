/**
 * NDMSPC UI — builds an authentication config from flat, env-shaped values.
 *
 * The library never reads environment variables itself: the consuming app reads
 * its own env (e.g. `import.meta.env.VITE_*`) and passes the values here. This is
 * the mapping the demo app uses, exported so other apps can reuse it.
 */
import type { NdmspcAuthConfig, NdmspcAuthProviderConfig, NdmspcIdentityProvider } from "./types";

/** Flat, env-shaped inputs for {@link buildNdmspcAuthConfig}. */
export interface NdmspcAuthEnvOptions {
  /** Official Keycloak: base URL, realm and the SPA client id. */
  keycloakUrl?: string;
  keycloakRealm?: string;
  keycloakClientId?: string;
  /** Brokered identity providers, `"alias|Label,alias|Label"`. */
  keycloakIdentityProviders?: string;
  /**
   * Which Keycloak sign-in buttons to offer: `"broker"` (the brokered identity
   * providers), `"local"` (the realm's own login) or `"both"`. When unset the
   * provider's own default applies — brokering if identity providers are
   * configured, the realm login otherwise.
   */
  keycloakLoginMode?: string;
  /** Direct OIDC provider (bypassing the broker): issuer and public client id. */
  oidcIssuer?: string;
  oidcClientId?: string;
  /** Optional token-endpoint override (e.g. a backend proxy for the exchange). */
  oidcTokenEndpoint?: string;
  /** HTTPS endpoint requiring a client certificate (x509/mTLS). */
  x509ProbeUrl?: string;
}

/**
 * Builds an {@link NdmspcAuthConfig} from flat values, skipping any provider
 * whose required values are missing. Returns `undefined` when nothing is
 * configured, so the result can be passed straight to `NdmspcApp` or
 * `NdmspcAuthProvider`.
 */
export function buildNdmspcAuthConfig(input: NdmspcAuthEnvOptions): NdmspcAuthConfig | undefined {
  const providers: NdmspcAuthProviderConfig[] = [];

  const { keycloakUrl, keycloakRealm, keycloakClientId } = input;
  if (keycloakUrl && keycloakRealm && keycloakClientId) {
    providers.push({
      id: "ndmspc",
      label: "NDMSPC",
      kind: "keycloak",
      url: keycloakUrl,
      realm: keycloakRealm,
      clientId: keycloakClientId,
      identityProviders: parseIdentityProviders(input.keycloakIdentityProviders),
      loginMode: parseLoginMode(input.keycloakLoginMode),
    });
  }

  const { oidcIssuer, oidcClientId } = input;
  if (oidcIssuer && oidcClientId) {
    providers.push({
      id: "cern",
      label: "CERN",
      kind: "oidc",
      issuer: oidcIssuer,
      clientId: oidcClientId,
      tokenEndpoint: input.oidcTokenEndpoint || undefined,
    });
  }

  if (input.x509ProbeUrl) {
    providers.push({
      id: "x509",
      label: "X.509 certificate",
      kind: "x509",
      probeUrl: input.x509ProbeUrl,
    });
  }

  return providers.length > 0 ? { providers } : undefined;
}

/**
 * Parses the login mode. Returns `undefined` when unset or unrecognised, so the
 * provider's own default applies.
 */
function parseLoginMode(value: string | undefined): "both" | "local" | "broker" | undefined {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "both" || normalized === "local" || normalized === "broker") {
    return normalized;
  }
  return undefined;
}

/** Parses `"cern|CERN,google|Google"` into brokered IdP entries. */
function parseIdentityProviders(value: string | undefined): NdmspcIdentityProvider[] {
  if (!value) return [];
  const idps: NdmspcIdentityProvider[] = [];
  for (const entry of value.split(",")) {
    const [alias, label] = entry.split("|");
    const trimmedAlias = alias?.trim() ?? "";
    if (trimmedAlias.length === 0) continue;
    idps.push({ alias: trimmedAlias, label: (label ?? trimmedAlias).trim() });
  }
  return idps;
}
