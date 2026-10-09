import { env } from "@/lib/utils/runtimeEnv";

type GtagWindow = Window & {
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
};

function gtagWindow() {
  return window as GtagWindow;
}

/**
 * Google Analytics measurement ID, injected at build time through the
 * VITE_GA_ID environment variable. Empty when analytics is not configured.
 */
export function getGtagId(): string {
  return env("VITE_GA_ID") || "";
}

export function isAnalyticsConfigured(): boolean {
  return getGtagId().length > 0;
}

export function loadGtag(trackingId?: string) {
  const id = trackingId || getGtagId();
  // Analytics is opt-in: without a measurement ID nothing is loaded.
  if (!id) return;
  // Don't load twice
  if (gtagWindow().gtag) return;

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(script);

  const w = gtagWindow();
  const dataLayer: unknown[] = w.dataLayer ?? [];
  w.dataLayer = dataLayer;
  function gtag() {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  }
  w.gtag = gtag;
  w.gtag("js", new Date());
  w.gtag("config", id);
}

export function isAnalyticsGranted() {
  try {
    return localStorage.getItem("analytics_consent") === "granted";
  } catch {
    return false;
  }
}

export function hasAnalyticsConsent() {
  try {
    return localStorage.getItem("analytics_consent") !== null;
  } catch {
    return false;
  }
}

export function clearAnalyticsConsent() {
  try {
    localStorage.removeItem("analytics_consent");
    try {
      window.dispatchEvent(new CustomEvent("analytics-consent"));
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

/**
 * Re-opens the consent dialog with the stored choice forgotten, so it can be answered again. The
 * dialog is anchored to `anchor` when one is given, else it appears on its own; this is what the
 * account menu's "Analytics preferences" opens.
 */
export function openAnalyticsConsent(anchor?: HTMLElement) {
  clearAnalyticsConsent();
  const rect = anchor?.getBoundingClientRect();
  window.dispatchEvent(
    rect === undefined
      ? new CustomEvent("analytics-open")
      : new CustomEvent("analytics-open", { detail: { rect } }),
  );
}

export function setAnalyticsConsent(granted: boolean) {
  try {
    localStorage.setItem("analytics_consent", granted ? "granted" : "denied");
    try {
      window.dispatchEvent(new CustomEvent("analytics-consent", { detail: { granted } }));
    } catch {
      // ignore if dispatch fails
    }
  } catch {
    // ignore
  }
}
