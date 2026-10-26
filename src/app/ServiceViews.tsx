/**
 * NDMSPC UI (demo app) — one component per service a tab can show.
 *
 * Each view is its own lazy chunk, so a tab's code — and what only that tab
 * needs, like the pad view's ndmvr/jsroot stack — is fetched when the tab is
 * first opened, not with the entry bundle. All views are handed the app-wide
 * `AUTH_SERVICE`, so moving between tabs never starts a second auth session.
 * Every view is env-driven, as the library itself reads no environment variables.
 */
import { lazy } from "react";

export const RoomsView = lazy(() => import("./views/RoomsView"));
export const StatsView = lazy(() => import("./views/StatsView"));
export const RoomView = lazy(() => import("./views/RoomView"));
export const SchemaView = lazy(() => import("./views/SchemaView"));
export const PadView = lazy(() => import("./views/PadView"));
export const BrowserView = lazy(() => import("./views/BrowserView"));
export const ToolsView = lazy(() => import("./views/ToolsView"));
