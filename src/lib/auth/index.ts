/**
 * NDMSPC UI — authentication core barrel.
 *
 * Re-exports the framework-agnostic service and its public types.
 */
export { NdmspcAuthService } from "./NdmspcAuthService";
export { authOptionsFromProviders } from "./options";
export { buildNdmspcAuthConfig } from "./envConfig";
export type { NdmspcAuthEnvOptions } from "./envConfig";
export type {
  NdmspcAuthConfig,
  NdmspcAuthError,
  NdmspcAuthErrorCode,
  NdmspcAuthKind,
  NdmspcAuthListener,
  NdmspcAuthOption,
  NdmspcAuthProviderBase,
  NdmspcAuthProviderConfig,
  NdmspcAuthState,
  NdmspcAuthStatus,
  NdmspcIdentityProvider,
  NdmspcKeycloakProvider,
  NdmspcOidcProvider,
  NdmspcUserProfile,
  NdmspcUserProfileClaims,
  NdmspcX509Provider,
} from "./types";
