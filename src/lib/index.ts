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
export { randomUUID } from "./compatibility/cryptoCompatibility";
export { isLegacyWebXRRuntime } from "./compatibility/webxrCompatibility";
