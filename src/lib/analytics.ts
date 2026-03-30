export function loadGtag(trackingId?: string) {
  const id = trackingId || (import.meta.env?.VITE_GA_ID as string) || "G-LK3BYJWBK8";
  // Don't load twice
  if ((window as any).gtag) return;

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(script);

  ;(window as any).dataLayer = (window as any).dataLayer || [];
  function gtag(){(window as any).dataLayer.push(arguments);} 
  (window as any).gtag = gtag;
  (window as any).gtag('js', new Date());
  (window as any).gtag('config', id);
}

export function isAnalyticsGranted() {
  try {
    return localStorage.getItem('analytics_consent') === 'granted';
  } catch (e) {
    return false;
  }
}

export function hasAnalyticsConsent() {
  try {
    return localStorage.getItem('analytics_consent') !== null;
  } catch (e) {
    return false;
  }
}

export function clearAnalyticsConsent() {
  try {
    localStorage.removeItem('analytics_consent');
    try {
      window.dispatchEvent(new CustomEvent('analytics-consent'));
    } catch (e) {
      // ignore
    }
  } catch (e) {
    // ignore
  }
}

export function setAnalyticsConsent(granted: boolean) {
  try {
    localStorage.setItem('analytics_consent', granted ? 'granted' : 'denied');
    try {
      window.dispatchEvent(new CustomEvent('analytics-consent', { detail: { granted } }));
    } catch (e) {
      // ignore if dispatch fails
    }
  } catch (e) {
    // ignore
  }
}
