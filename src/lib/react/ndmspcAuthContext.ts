/**
 * NDMSPC UI — authentication React context.
 *
 * Kept separate from the provider component so `useNdmspcAuth` can live in its
 * own module (avoids react-refresh warnings and circular imports).
 */
import { createContext, useContext } from "react";

import type { NdmspcAuthService } from "../auth/NdmspcAuthService";

/** @internal */
export const NdmspcAuthContext = createContext<NdmspcAuthService | null>(null);

/**
 * Reads the {@link NdmspcAuthService} from context.
 *
 * @throws when called outside of `NdmspcAuthProvider`.
 * @internal
 */
export function useNdmspcAuthService(): NdmspcAuthService {
  const service = useContext(NdmspcAuthContext);
  if (service === null) {
    throw new Error("useNdmspcAuth must be used within <NdmspcAuthProvider>.");
  }
  return service;
}
