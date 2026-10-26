const isLocalDevHost =
  typeof window !== "undefined" &&
  ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);

const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
const isHeadsetBrowser = /OculusBrowser|Quest|Meta Quest|Pico|VIVE|VR/i.test(userAgent);

// three is only touched by this localhost emulator shim, and the 3D scenes that
// need the patched prototype are lazy, so loading it here (not at module scope)
// keeps the three.js stack out of the startup bundle.
if (isLocalDevHost) {
  void import("three").then(({ Material }) => {
    if (typeof (Material.prototype as { onBuild?: unknown }).onBuild !== "function") {
      (Material.prototype as { onBuild?: () => void }).onBuild = () => {};
    }
  });
}

export function isLegacyWebXRRuntime() {
  const xr =
    typeof navigator !== "undefined"
      ? (
          navigator as Navigator & {
            xr?: XRSystem & {
              requestDevice?: unknown;
            };
          }
        ).xr
      : undefined;

  const requestSession = xr?.requestSession;
  const requestSessionSource =
    typeof requestSession === "function" ? Function.prototype.toString.call(requestSession) : "";
  const xrConstructorSource = xr?.constructor
    ? Function.prototype.toString.call(xr.constructor)
    : "";
  const lowerRequestSessionSource = requestSessionSource.toLowerCase();
  const lowerConstructorSource = xrConstructorSource.toLowerCase();
  const isNativeRequestSession = requestSessionSource.includes("[native code]");
  const isLocalDevEmulator = isLocalDevHost && !isHeadsetBrowser;

  const hasPolyfillScript =
    typeof document !== "undefined" &&
    Array.from(document.scripts).some((script) =>
      script.src.toLowerCase().includes("webxr-polyfill"),
    );

  return (
    Boolean(xr) &&
    (hasPolyfillScript ||
      typeof (globalThis as { WebXRPolyfill?: unknown }).WebXRPolyfill !== "undefined" ||
      typeof (globalThis as { XRCoordinateSystem?: unknown }).XRCoordinateSystem !== "undefined" ||
      typeof xr?.requestDevice === "function" ||
      xr?.constructor?.name.toLowerCase().includes("polyfill") ||
      lowerConstructorSource.includes("polyfill") ||
      lowerConstructorSource.includes("emulatedxrdevice") ||
      (requestSessionSource.length > 0 &&
        !isNativeRequestSession &&
        (lowerRequestSessionSource.includes("polyfill") ||
          lowerRequestSessionSource.includes("coordinatesystem") ||
          lowerRequestSessionSource.includes("emulatedxrdevice") ||
          !isLocalDevEmulator)))
  );
}

if (isLegacyWebXRRuntime() && typeof navigator !== "undefined") {
  try {
    Object.defineProperty(navigator, "xr", {
      value: undefined,
      configurable: true,
    });
  } catch (error) {
    console.warn("[WebXR] Could not disable localhost navigator.xr polyfill", error);
  }
}

if (isLocalDevHost && !isHeadsetBrowser && "XRWebGLBinding" in globalThis) {
  Object.defineProperty(globalThis, "XRWebGLBinding", {
    value: undefined,
    configurable: true,
  });
}
