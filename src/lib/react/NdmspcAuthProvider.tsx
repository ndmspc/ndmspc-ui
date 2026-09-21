/**
 * NDMSPC UI — authentication provider.
 *
 * Creates (or accepts) an {@link NdmspcAuthService}, exposes it through context
 * and initializes it once on mount.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { NdmspcAuthService } from "../auth/NdmspcAuthService";
import type { NdmspcAuthConfig, NdmspcAuthProviderConfig } from "../auth/types";
import { NdmspcAuthContext } from "./ndmspcAuthContext";

export interface NdmspcAuthProviderProps {
  children: ReactNode;
  /**
   * Authentication configuration. Pass a stable reference (module-level or
   * memoized) so the service is not reconfigured on every render.
   */
  config?: NdmspcAuthConfig;
  /**
   * Pre-built service to use instead of letting the provider create one. When
   * supplied, the provider does not own or dispose the service.
   */
  service?: NdmspcAuthService;
}

/**
 * Provides an {@link NdmspcAuthService} to the tree and calls `init()` once.
 *
 * @example
 * ```tsx
 * <NdmspcAuthProvider config={{ providers: [{ id: "ndmspc", label: "NDMSPC", kind: "keycloak", url, realm, clientId }] }}>
 *   <NdmspcLogin />
 * </NdmspcAuthProvider>
 * ```
 */
export default function NdmspcAuthProvider({ children, config, service }: NdmspcAuthProviderProps) {
  const [entry] = useState(() => ({
    service: service ?? new NdmspcAuthService(config),
    owned: service === undefined,
  }));
  const authService = entry.service;
  const ownsService = entry.owned;
  const configuredRef = useRef<NdmspcAuthConfig | undefined>(ownsService ? config : undefined);

  useEffect(() => {
    if (!ownsService) return;
    if (configEquals(configuredRef.current, config)) return;
    configuredRef.current = config;
    if (config) authService.configure(config);
  }, [authService, config, ownsService]);

  useEffect(() => {
    void authService.init();
  }, [authService]);

  useEffect(
    () => () => {
      if (ownsService) authService.dispose();
    },
    [authService, ownsService],
  );

  return <NdmspcAuthContext.Provider value={authService}>{children}</NdmspcAuthContext.Provider>;
}

/** Structural comparison so an inline config literal does not reconfigure the service. */
function configEquals(a?: NdmspcAuthConfig, b?: NdmspcAuthConfig): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return providersEqual(a.providers, b.providers);
}

function providersEqual(a: NdmspcAuthProviderConfig[], b: NdmspcAuthProviderConfig[]): boolean {
  return a.length === b.length && a.every((provider, index) => deepEqual(provider, b[index]));
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((key) => key in b && deepEqual(a[key], b[key]));
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
