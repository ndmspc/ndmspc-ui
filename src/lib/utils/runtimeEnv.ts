/**
 * NDMSPC UI — the deployment's runtime settings.
 *
 * Vite inlines every `VITE_*` value into the bundle at build time, so a value baked that way
 * cannot be changed per deployment. A server that serves this page may therefore hand the
 * deployment's own settings to it at runtime, as `window.__NDMSPC_ENV__` (the ndmspc server does,
 * from the `VITE_*` variables its process was started with — see the ndmspc `http` docs).
 *
 * Read settings through {@link env}: it prefers the injected value and falls back to the
 * build-time one, so a page served without the bridge behaves exactly as it did before.
 *
 * Only public values belong here. A `VITE_*` value is visible to anyone who can load the page
 * (Vite puts it in the bundle), so never put a secret in one.
 */

/** The settings a server may inject into the page, by `VITE_*` name. */
export type NdmspcRuntimeEnv = Record<string, string | undefined>;

/** The injected settings, or an empty object when the page carries none. */
function injected(): NdmspcRuntimeEnv {
  const value = (globalThis as { __NDMSPC_ENV__?: unknown }).__NDMSPC_ENV__;
  return typeof value === "object" && value !== null ? (value as NdmspcRuntimeEnv) : {};
}

/**
 * A deployment setting by name.
 *
 * @param key The `VITE_*` name, e.g. `"VITE_NDMSPC_SERVICES"`.
 * @returns The value the deployment injected, else the one built into the bundle.
 */
export function env(key: string): string | undefined {
  const runtime = injected()[key];
  if (typeof runtime === "string" && runtime.length > 0) return runtime;
  return import.meta.env[key] as string | undefined;
}
