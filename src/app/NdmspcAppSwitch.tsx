import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import { NdmspcBootSplash } from "@/lib";
import NdmspcNgntAppOld from "@/app_old/components/pages/NdmspcNgntAppOld";
import { RoomView, RoomsView, ToolsView } from "./ServiceViews";
import { SERVICES } from "./services";
import type { NdmspcService, NdmspcServiceKey } from "./services";

type Variant = "legacy" | NdmspcServiceKey;

interface VariantTab {
  key: Variant;
  label: string;
}

/**
 * The tabs offered: "Legacy" (the app under `app_old`) plus one per service this
 * build lists in `VITE_NDMSPC_SERVICES`, in that order.
 */
const VARIANTS: readonly VariantTab[] = [
  { key: "legacy", label: "Legacy" },
  ...SERVICES.map((service) => ({ key: service.key, label: service.label })),
];

/** Tab keys that have been renamed, so a stored choice still means something. */
const RENAMED = new Map<string, Variant>([
  ["classic", "legacy"],
  ["next", "rooms"],
]);

/** What loads before the user picks a tab: the first service in the list. */
const DEFAULT_VARIANT: Variant = SERVICES[0].key;

const VARIANT_KEY = "ndmspc:ui-variant";

export default function NdmspcAppSwitch() {
  const [variant, setVariant] = useState(readStoredVariant);

  useEffect(() => {
    try {
      localStorage.setItem(VARIANT_KEY, variant);
    } catch {
      // Storage unavailable (e.g. private mode): keep the in-memory selection.
    }
  }, [variant]);

  return (
    <>
      {/* Only the active service is mounted. The room view and the tools view
          each open a websocket to the room they point at, so keeping both alive
          would put two connections on that room — two entries in its client
          list, two re-auth handshakes. Leaving a service disconnects it;
          returning reconnects and re-lists (its `session.dispose()` closes the
          socket). Nothing is lost that matters: the views are env-driven, and
          the auth session is shared, so a returning view is authenticated at
          once rather than flashing the sign-in card.
          The legacy app is the exception — it stays mounted, because a hidden
          WebGL canvas is far cheaper to keep than to rebuild, and `hidden`
          (display:none) rather than `invisible` keeps its painted layers from
          lingering over the active view. */}
      <div className="relative h-full w-full">
        <div className={cn("absolute inset-0", variant !== "legacy" && "hidden")}>
          <NdmspcNgntAppOld />
        </div>
        {SERVICES.map((service) =>
          variant === service.key ? (
            <div key={service.key} className="absolute inset-0">
              <ServicePane service={service} />
            </div>
          ) : null,
        )}
      </div>

      <div className="fixed bottom-4 left-1/2 z-[9999] -translate-x-1/2">
        <div
          role="tablist"
          aria-label="NDMSPC UI version"
          className="flex items-center gap-0.5 rounded-full border border-border/60 bg-background/80 p-0.5 shadow-lg backdrop-blur-md"
        >
          {VARIANTS.map(({ key, label }) => {
            const isActive = variant === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setVariant(key)}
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

/** The view a service shows. */
function ServicePane({ service }: { service: NdmspcService }) {
  if (service.key === "rooms") return <RoomsView />;
  if (service.key === "room") return <RoomView />;
  return <ToolsView service={service} />;
}

/**
 * The stored tab, when it is still one of the offered ones — "next" was the rooms
 * view before it became a service of its own, and "classic" is now "legacy".
 */
function readStoredVariant(): Variant {
  try {
    const stored = localStorage.getItem(VARIANT_KEY) ?? "";
    const wanted = RENAMED.get(stored) ?? stored;
    return VARIANTS.find((tab) => tab.key === wanted)?.key ?? DEFAULT_VARIANT;
  } catch {
    return DEFAULT_VARIANT;
  }
}
