/**
 * NDMSPC UI — internal authentication helpers.
 *
 * Small, dependency-free coercions and error helpers shared by the adapters.
 * Not exported from the library barrel.
 */
import type { NdmspcAuthError, NdmspcAuthErrorCode, NdmspcAuthKind } from "./types";

/** True for plain (non-array, non-null) objects. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns the value when it is a non-empty string, otherwise `undefined`. */
export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Coerces an array of strings, dropping non-string entries. */
export function toStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter((entry): entry is string => typeof entry === "string");
  return strings.length > 0 ? strings : undefined;
}

/** Returns the first key whose value is a non-empty string. */
export function firstString(
  source: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const value = asString(source[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

/** Builds a normalized {@link NdmspcAuthError}. */
export function createAuthError(
  code: NdmspcAuthErrorCode,
  message: string,
  providerId: string | null,
  kind: NdmspcAuthKind | null,
  retryable = false,
): NdmspcAuthError {
  return { code, message, providerId, kind, retryable };
}

/** Narrows an unknown value thrown by an adapter to a {@link NdmspcAuthError}. */
export function toAuthError(
  error: unknown,
  providerId: string | null,
  kind: NdmspcAuthKind | null,
): NdmspcAuthError {
  if (isRecord(error) && typeof error.code === "string" && typeof error.message === "string") {
    return {
      code: error.code as NdmspcAuthErrorCode,
      message: error.message,
      providerId: asString(error.providerId) ?? providerId,
      kind: (error.kind as NdmspcAuthKind | null) ?? kind,
      retryable: error.retryable === true,
    };
  }
  return createAuthError(
    "login_failed",
    error instanceof Error ? error.message : "Authentication failed.",
    providerId,
    kind,
    true,
  );
}
