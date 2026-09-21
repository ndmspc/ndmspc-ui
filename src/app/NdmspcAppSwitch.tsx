import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import { NdmspcBootSplash } from "@/lib";
import NdmspcNextApp from "./NdmspcNextApp";
import NdmspcNgntAppOld from "@/app_old/components/pages/NdmspcNgntAppOld";

type UiVariant = "classic" | "next";

const UI_VARIANT_KEY = "ndmspc:ui-variant";

const UI_VARIANTS: ReadonlyArray<{ value: UiVariant; label: string }> = [
  { value: "classic", label: "Classic" },
  { value: "next", label: "Next" },
];

function readStoredVariant(): UiVariant {
  try {
    return localStorage.getItem(UI_VARIANT_KEY) === "next" ? "next" : "classic";
  } catch {
    return "classic";
  }
}

export default function NdmspcAppSwitch() {
  const [variant, setVariant] = useState<UiVariant>(readStoredVariant);

  useEffect(() => {
    try {
      localStorage.setItem(UI_VARIANT_KEY, variant);
    } catch {
      // Storage unavailable (e.g. private mode): keep the in-memory selection.
    }
  }, [variant]);

  return (
    <>
      {/* Both apps stay mounted so switching channels preserves their state
          (selected workspace, inspector, websocket); the inactive one is only
          hidden, never unmounted. `hidden` (display:none) rather than
          `invisible` so its painted layers — the always-on WebGL canvas and the
          backdrop-blur header — cannot linger over the active app. */}
      <div className="relative h-full w-full">
        <div className={cn("absolute inset-0", variant === "next" && "hidden")}>
          <NdmspcNgntAppOld />
        </div>
        <div className={cn("absolute inset-0", variant === "classic" && "hidden")}>
          <NdmspcNextApp />
        </div>
      </div>

      <div className="fixed bottom-4 left-1/2 z-[9999] -translate-x-1/2">
        <div
          role="tablist"
          aria-label="NDMSPC UI version"
          className="flex items-center gap-0.5 rounded-full border border-border/60 bg-background/80 p-0.5 shadow-lg backdrop-blur-md"
        >
          {UI_VARIANTS.map(({ value, label }) => {
            const isActive = variant === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setVariant(value)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* App-wide startup overlay; any boot work can drive it via the library's
          showBootSplash/hideBootSplash (the auth service does, around the
          sign-in and sign-out redirects). */}
      <NdmspcBootSplash />
    </>
  );
}
