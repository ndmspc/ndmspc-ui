/**
 * NDMSPC UI — PKCE / JWT primitives for the direct OIDC flow.
 *
 * Uses the Web Crypto API, which requires a secure context (HTTPS or
 * localhost). Base64url helpers are dependency-free.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** Encodes bytes as a base64url string without padding. */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes a base64url string into bytes. */
export function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Returns a base64url string built from `byteLength` bytes of entropy. */
export function randomUrlSafe(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/** PKCE code verifier: 43 characters from the unreserved set. */
export function createCodeVerifier(): string {
  return randomUrlSafe(32);
}

/** PKCE code challenge for the `S256` method. */
export async function sha256Base64Url(input: string): Promise<string> {
  if (globalThis.crypto?.subtle === undefined) {
    throw new Error(
      "crypto.subtle is unavailable; OIDC requires a secure context (HTTPS or localhost).",
    );
  }
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(input));
  return base64UrlEncode(new Uint8Array(digest));
}

/** Decodes a JWT payload (no signature verification). */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const parsed: unknown = JSON.parse(textDecoder.decode(base64UrlDecode(parts[1])));
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
