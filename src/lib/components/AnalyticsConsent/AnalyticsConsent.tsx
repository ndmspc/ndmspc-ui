import { useEffect, useState, type CSSProperties } from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "../ui/button";
import {
  isAnalyticsConfigured,
  loadGtag,
  isAnalyticsGranted,
  setAnalyticsConsent,
  hasAnalyticsConsent,
} from "../../utils/analytics";

export default function AnalyticsConsent() {
  const [visible, setVisible] = useState(() => isAnalyticsConfigured() && !hasAnalyticsConsent());
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const updateVisible = (granted?: boolean) => {
      // No measurement ID configured: there is nothing to consent to.
      if (!isAnalyticsConfigured()) {
        setVisible(false);
        return;
      }
      // if consent already saved (granted or denied) we should not show the dialog
      if (hasAnalyticsConsent()) {
        // if granted, load gtag; either way hide the dialog
        if (typeof granted === "boolean" ? granted : isAnalyticsGranted()) {
          loadGtag();
        }
        setVisible(false);
      } else {
        setVisible(true);
      }
    };

    // initial check: load gtag when consent was already granted
    if (isAnalyticsGranted()) {
      loadGtag();
    }

    const handler = (ev: Event) => {
      // All conditional logic is evaluated before the try: the React Compiler
      // cannot compile value blocks (conditional/logical/optional chaining)
      // inside a try/catch statement.
      const detail = (ev as CustomEvent | undefined)?.detail;
      const granted = typeof detail?.granted === "boolean" ? detail.granted : undefined;
      try {
        updateVisible(granted);
      } catch {
        updateVisible();
      }
    };

    window.addEventListener("analytics-consent", handler as EventListener);
    const openHandler = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && detail.rect) {
        try {
          // DOMRect is not serializable across some boundaries, but we only dispatch in-page.
          setAnchorRect(detail.rect as DOMRect);
          setVisible(true);
          return;
        } catch {
          // ignore and fall through to default
        }
      }
      // fallback: make visible according to existing logic
      updateVisible();
    };
    window.addEventListener("analytics-open", openHandler as EventListener);
    // also listen to storage events (other tabs)
    const storageHandler = (e: StorageEvent) => {
      if (e.key === "analytics_consent") {
        updateVisible();
      }
    };
    window.addEventListener("storage", storageHandler);

    return () => {
      window.removeEventListener("analytics-consent", handler as EventListener);
      window.removeEventListener("storage", storageHandler);
      window.removeEventListener("analytics-open", openHandler as EventListener);
    };
  }, []);

  const accept = () => {
    setAnalyticsConsent(true);
    loadGtag();
    setVisible(false);
  };

  const decline = () => {
    setAnalyticsConsent(false);
    setVisible(false);
  };

  if (!visible) return null;

  const styleBase: CSSProperties = {
    position: "fixed",
    zIndex: 9999,
    maxWidth: 360,
  };

  if (anchorRect) {
    // position below the anchor, left-aligned where possible
    const dlgMaxWidth = 360;
    const margin = 8;
    const estHeight = 160; // estimated dialog height for overflow checks
    const winW = window.innerWidth;
    const winH = window.innerHeight;

    // compute left, clamp so dialog stays within viewport
    let left = Math.round(anchorRect.left + window.scrollX);
    if (left + dlgMaxWidth + margin > winW) {
      left = Math.max(margin, winW - dlgMaxWidth - margin) + window.scrollX;
    }
    styleBase.left = left + "px";

    // compute top: prefer below anchor, but if it would overflow, place above
    const belowTop = anchorRect.bottom + window.scrollY + 8;
    if (belowTop + estHeight + margin > window.scrollY + winH) {
      // place above
      const aboveTop = anchorRect.top + window.scrollY - estHeight - 8;
      styleBase.top = Math.max(margin + window.scrollY, aboveTop) + "px";
    } else {
      styleBase.top = belowTop + "px";
    }
  } else {
    styleBase.right = 16;
    styleBase.bottom = 16;
  }

  return (
    // The app's own surfaces, not a white box: the prompt is a card like the tour's, so it reads as part
    // of the app in either theme. Positioning stays inline — it is computed from the anchor.
    <div
      style={styleBase}
      className="rounded-xl bg-popover p-3.5 text-popover-foreground shadow-2xl ring-1 ring-foreground/10"
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="flex flex-col gap-1">
          <p className="text-[13px] font-medium text-foreground">Anonymous usage analytics</p>
          <p className="text-[12px] leading-5 text-muted-foreground">
            Counted in aggregate only — no personal data, and no tracking across sites. It shows
            which parts of the app are actually used.
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <Button type="button" variant="outline" size="sm" onClick={decline}>
          Decline
        </Button>
        <Button type="button" size="sm" onClick={accept}>
          Allow
        </Button>
      </div>
    </div>
  );
}
