import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import {
  NdmspcActivityOverlay,
  NdmspcBootSplash,
  NdmspcNotifications,
  NdmspcRoomLink,
} from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";
import NdmspcNgntAppOld from "@/app_old/components/pages/NdmspcNgntAppOld";
import { BrowserView, PadView, RoomView, RoomsView, SchemaView, ToolsView } from "./ServiceViews";
import { AUTH_SERVICE, SERVICES } from "./services";
import type { NdmspcService, NdmspcServiceKey } from "./services";
import { boolFromEnv, toolsViewFromEnv } from "./serviceList";

type Variant = NdmspcServiceKey;

interface VariantTab {
  key: Variant;
  label: string;
}

/**
 * The tabs offered: one per service this build lists in
 * `VITE_NDMSPC_SERVICES`, in that order. "Legacy" (the app under `app_old`) is
 * one of them, offered only when the list names it.
 */
const VARIANTS: readonly VariantTab[] = SERVICES.map((service) => ({
  key: service.key,
  label: service.label,
}));

/** Whether this build offers the legacy app at all. */
const HAS_LEGACY = SERVICES.some((service) => service.key === "legacy");

/** The services shown as ordinary panes; the legacy app is mounted separately. */
const PANE_SERVICES = SERVICES.filter((service) => service.key !== "legacy");

/** Tab keys that have been renamed, so a stored choice still means something. */
const RENAMED = new Map<string, Variant>([
  ["classic", "legacy"],
  ["next", "rooms"],
]);

/** What loads before the user picks a tab: the first service in the list. */
const DEFAULT_VARIANT: Variant = SERVICES[0].key;

const VARIANT_KEY = "ndmspc:ui-variant";

/** Whether a room link in the page URL is honored (`VITE_NDMSPC_ROOM_LINK_ENABLED`). */
const ROOM_LINK_ENABLED = boolFromEnv(env("VITE_NDMSPC_ROOM_LINK_ENABLED"));

/** Which tool panel the entered room shows (`VITE_NDMSPC_ROOM_TOOLS_VIEW`). */
const ROOM_TOOLS_VIEW = toolsViewFromEnv(env("VITE_NDMSPC_ROOM_TOOLS_VIEW"));

/** The router base a room link resolves against; empty = the UI's own origin. */
const ROOM_BASE_URL = env("VITE_NDMSPC_ROOM_URL");

/**
 * How long a room action may run before the blocking overlay appears, in ms. Set from
 * `VITE_NDMSPC_ACTIVITY_DELAY_MS`; a quick action that answers within the window never flashes it.
 */
const ACTIVITY_DELAY_MS = (() => {
  const value = Number(env("VITE_NDMSPC_ACTIVITY_DELAY_MS"));
  return Number.isFinite(value) && value > 0 ? value : 300;
})();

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
          The legacy app, when the list offers it, is the exception — it stays
          mounted, because a hidden WebGL canvas is far cheaper to keep than to
          rebuild, and `hidden` (display:none) rather than `invisible` keeps its
          painted layers from lingering over the active view. */}
      {/* A room link in the page URL is honored here, once for the whole app: a pending
          link takes the shell over with its room, whatever tab this build opens on
          otherwise. Without one (or with the feature off) this is transparent. */}
      <NdmspcRoomLink
        enabled={ROOM_LINK_ENABLED}
        authService={AUTH_SERVICE}
        baseUrl={ROOM_BASE_URL}
        toolsView={ROOM_TOOLS_VIEW}
      >
        <div className="relative h-full w-full">
          {HAS_LEGACY ? (
            <div className={cn("absolute inset-0", variant !== "legacy" && "hidden")}>
              <NdmspcNgntAppOld />
            </div>
          ) : null}
          {PANE_SERVICES.map((service) =>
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
      </NdmspcRoomLink>

      {/* App-wide startup overlay; any boot work can drive it via the library's
          showBootSplash/hideBootSplash (the auth service does, around the
          sign-in and sign-out redirects). */}
      <NdmspcBootSplash />

      {/* App-wide websocket wait and outcome toasts, both driven by the room session: the toaster
          reports how it went, and the overlay locks the app while the room answers. A view whose panes
          carry their own block — the room's pane, the browser's — mounts one of its own, and this one
          stands down while it is there (the overlay counts them; see NdmspcActivityOverlay). */}
      <NdmspcActivityOverlay delayMs={ACTIVITY_DELAY_MS} />
      <NdmspcNotifications />
    </>
  );
}

/** The view a service shows; `legacy` is mounted separately, so it never arrives here. */
function ServicePane({ service }: { service: NdmspcService }) {
  if (service.key === "rooms") return <RoomsView />;
  if (service.key === "room") return <RoomView />;
  if (service.key === "tools") return <ToolsView service={service} />;
  if (service.key === "pad") return <PadView />;
  if (service.key === "schema") return <SchemaView />;
  if (service.key === "browser") return <BrowserView />;
  return null;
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
