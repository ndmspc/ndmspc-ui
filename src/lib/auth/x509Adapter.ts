/**
 * NDMSPC UI — x509 client-certificate adapter.
 *
 * The mutual-TLS handshake is performed by the browser, not by this code: the
 * `fetch` below only triggers it by requesting an endpoint that demands a
 * client certificate. On success the certificate's identity is read from a
 * response header (the ndmspc front door sets `X-Ndmspc-User`) or, when the
 * header is absent, from the JSON body.
 */
import type { NdmspcUserProfile, NdmspcUserProfileClaims, NdmspcX509Provider } from "./types";
import { createAuthError, firstString, isRecord, toStringArray } from "./utils";

/**
 * Default probe timeout in milliseconds.
 *
 * Generous on purpose: the first request makes the browser show its
 * certificate picker, and that is interactive — aborting while the user is
 * choosing looks exactly like "no certificate was accepted".
 */
const DEFAULT_TIMEOUT_MS = 30_000;
/** Response header the ndmspc mutual-TLS front door uses for the identity. */
const DEFAULT_IDENTITY_HEADER = "X-Ndmspc-User";

export class X509Adapter {
  private readonly config: NdmspcX509Provider;

  constructor(config: NdmspcX509Provider) {
    this.config = config;
  }

  /** Id of the provider this adapter belongs to. */
  get providerId(): string {
    return this.config.id;
  }

  /** Whether the service should probe on `init()` without an explicit login. */
  get autoProbe(): boolean {
    return this.config.autoProbe === true;
  }

  /**
   * Requests the mTLS endpoint.
   *
   * @returns the mapped profile, or `null` when the endpoint answered without a
   *   client certificate (`401`/`403`) — i.e. the user is anonymous.
   * @throws an `NdmspcAuthError` when the certificate could not be negotiated
   *   (`no_certificate`) or the endpoint failed for another reason
   *   (`provider_unavailable`).
   */
  async probe(): Promise<NdmspcUserProfile | null> {
    const method = this.config.method ?? "GET";
    const timeoutMs = this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const mapper = this.config.mapProfile ?? defaultProfileClaims;
    const identityHeader = this.config.identityHeader ?? DEFAULT_IDENTITY_HEADER;

    let response: Response;
    try {
      response = await fetch(this.config.probeUrl, {
        method,
        headers: { Accept: "application/json" },
        // mTLS needs no cookies, and "omit" stays valid against a server that
        // answers with "Access-Control-Allow-Origin: *" (which rejects
        // credentialed requests).
        credentials: this.config.credentials ?? "omit",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // A cancelled/refused certificate, an untrusted server certificate and a
      // CORS-blocked response all reject the fetch, and only the browser's own
      // message says which — so it is logged before being mapped to the generic
      // authentication error.
      console.error(`[ndmspc-auth] x509 probe to ${this.config.probeUrl} failed:`, error);
      throw createAuthError(
        "no_certificate",
        `No client certificate was accepted by ${this.config.probeUrl}. Either none was offered when prompted, or the response could not be read (untrusted server certificate or blocked by CORS) — see the console for the browser's reason.`,
        this.config.id,
        "x509",
      );
    }

    if (response.status === 401 || response.status === 403) {
      return null;
    }
    if (!response.ok) {
      throw createAuthError(
        "provider_unavailable",
        `Certificate endpoint responded with status ${response.status}.`,
        this.config.id,
        "x509",
        true,
      );
    }

    // The front door reports the certificate identity in a response header; the
    // browser exposes it only when the server lists it in
    // "Access-Control-Expose-Headers".
    const identity = identityHeader.length > 0 ? response.headers.get(identityHeader) : null;
    if (identity !== null && identity.length > 0) {
      return {
        id: identity,
        username: identity,
        providerId: this.config.id,
        kind: "x509",
        raw: { identity },
      };
    }

    let raw: unknown = null;
    try {
      raw = await response.json();
    } catch {
      raw = null;
    }
    if (raw === null) {
      throw createAuthError(
        "provider_unavailable",
        "Certificate endpoint did not return a JSON identity.",
        this.config.id,
        "x509",
      );
    }

    return { ...mapper(raw), providerId: this.config.id, kind: "x509" };
  }
}

/** Lenient default mapper covering the common certificate-endpoint shapes. */
function defaultProfileClaims(raw: unknown): NdmspcUserProfileClaims {
  const claims = isRecord(raw) ? raw : {};
  const commonName = firstString(claims, ["cn", "commonName"]);
  const email = firstString(claims, ["email", "mail"]);

  return {
    id:
      firstString(claims, ["sub", "id", "subject", "dn", "distinguishedName"]) ??
      commonName ??
      email ??
      "x509-user",
    username: firstString(claims, ["preferred_username", "username", "uid"]) ?? commonName,
    name: firstString(claims, ["name", "displayName"]) ?? commonName,
    email,
    emailVerified: claims.email_verified === true,
    roles: toStringArray(claims.roles),
    groups: toStringArray(claims.groups),
    raw: claims,
  };
}
