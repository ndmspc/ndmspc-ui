/**
 * NDMSPC UI — public library API.
 *
 * Everything exported here is part of the published package surface.
 * Internal modules (components/*, utils/*) are not importable from outside.
 */
import "./index.css";

// The compatibility modules are exported (not just imported for their side
// effects) so bundlers cannot tree-shake them away — the WebXR runtime check
// and crypto.randomUUID on insecure origins are needed by consumers too.
export { AnalyticsConsent } from "./components/AnalyticsConsent";
export { NdmspcApp } from "./components/NdmspcApp";
export type { NdmspcAppProps } from "./components/NdmspcApp";
export { randomUUID } from "./compatibility/cryptoCompatibility";
export { isLegacyWebXRRuntime } from "./compatibility/webxrCompatibility";

// Authentication: a framework-agnostic service plus optional React bindings and
// a ready-made user-info component. Each part can be imported on its own.
export { NdmspcAuthService } from "./auth";
export { authOptionsFromProviders } from "./auth";
export { buildNdmspcAuthConfig } from "./auth";
export type { NdmspcAuthEnvOptions } from "./auth";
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
} from "./auth";
export { NdmspcAuthProvider, useNdmspcAuth } from "./react";
export type { NdmspcAuthApi, NdmspcAuthProviderProps } from "./react";
export { NdmspcLogin } from "./components/NdmspcLogin";
export type { NdmspcLoginProps } from "./components/NdmspcLogin";
export { NdmspcUserInfo } from "./components/NdmspcUserInfo";
export type { NdmspcUserInfoProps } from "./components/NdmspcUserInfo";

// Boot splash: an app-wide startup overlay driven by a small store, so any boot
// work — the auth redirect round-trip among others — can cover the viewport.
export { NdmspcBootSplash } from "./components/NdmspcBootSplash";
export {
  getBootSplashState,
  hideBootSplash,
  showBootSplash,
  subscribeBootSplash,
} from "./boot/bootSplash";
export type { NdmspcBootSplashOptions, NdmspcBootSplashState } from "./boot/bootSplash";
