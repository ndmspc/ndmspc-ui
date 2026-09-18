const browserCrypto = globalThis.crypto;

if (
  browserCrypto &&
  typeof browserCrypto.randomUUID !== "function" &&
  typeof browserCrypto.getRandomValues === "function"
) {
  Object.defineProperty(browserCrypto, "randomUUID", {
    configurable: true,
    value: () => {
      const bytes = browserCrypto.getRandomValues(new Uint8Array(16));

      // RFC 4122 version 4 UUID and variant bits.
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;

      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
      return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
    },
  });
}

/**
 * `crypto.randomUUID()` with the polyfill above applied. Importing this keeps
 * the polyfill in the bundle: browsers only expose `randomUUID` in secure
 * contexts, so plain-HTTP deployments would otherwise fail at runtime.
 */
export function randomUUID(): string {
  return browserCrypto.randomUUID();
}
