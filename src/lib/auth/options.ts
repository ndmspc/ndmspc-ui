/**
 * NDMSPC UI — derives the flat list of sign-in options from the configured
 * providers.
 *
 * Pure (no adapters, no browser APIs), so the set of buttons a configuration
 * produces can be reasoned about — and tested — without a browser.
 */
import type { NdmspcAuthOption, NdmspcAuthProviderConfig, NdmspcKeycloakProvider } from "./types";

/**
 * The mode a Keycloak provider runs in when `loginMode` is not set: brokered
 * identity providers are preferred, and a provider with none falls back to the
 * realm's own login so it never ends up with no button at all.
 */
function resolveLoginMode(provider: NdmspcKeycloakProvider): "both" | "local" | "broker" {
  if (provider.loginMode !== undefined) return provider.loginMode;
  return (provider.identityProviders ?? []).length > 0 ? "broker" : "local";
}

/**
 * Flattens providers into the options the UI renders.
 *
 * A Keycloak provider contributes its realm login and/or its brokered identity
 * providers according to its login mode (see {@link resolveLoginMode}); direct
 * OIDC and x509 providers contribute one option each.
 */
export function authOptionsFromProviders(
  providers: NdmspcAuthProviderConfig[],
): NdmspcAuthOption[] {
  const options: NdmspcAuthOption[] = [];

  for (const provider of providers) {
    if (provider.kind === "keycloak") {
      const mode = resolveLoginMode(provider);
      if (mode !== "broker") {
        options.push({
          id: provider.id,
          label: provider.label,
          kind: "keycloak",
          providerId: provider.id,
        });
      }
      if (mode !== "local") {
        for (const idp of provider.identityProviders ?? []) {
          options.push({
            id: `${provider.id}:${idp.alias}`,
            label: idp.label,
            kind: "keycloak",
            providerId: provider.id,
            idpHint: idp.alias,
          });
        }
      }
    } else if (provider.kind === "oidc") {
      options.push({
        id: provider.id,
        label: provider.label,
        kind: "oidc",
        providerId: provider.id,
      });
    } else {
      options.push({
        id: provider.id,
        label: provider.label,
        kind: "x509",
        providerId: provider.id,
      });
    }
  }

  return options;
}
