/**
 * NDMSPC UI — public library API.
 *
 * Everything exported here is part of the published package surface.
 * Internal modules (components/*, utils/*) are not importable from outside.
 */
import "./index.css";

// The compatibility modules are exported (not just imported for their side
// effects) so bundlers cannot tree-shake them away — the WebXR runtime check
// and crypto.randomUUID on insecure origins are needed by consumers too.
export { AnalyticsConsent } from "./components/AnalyticsConsent";
// App chrome: the top bar (brand + Help + account menu) that owns the app-level utilities. Mount it
// once at the top of the shell; `NdmspcUserMenu` is the avatar dropdown it carries and can be used on
// its own. The theme it wires in is a module-level store, read through `useNdmspcTheme`.
export { NdmspcAppBar } from "./components/NdmspcAppBar";
export type { NdmspcAppBarProps } from "./components/NdmspcAppBar";
export { NdmspcUserMenu } from "./components/NdmspcUserMenu";
export type { NdmspcUserMenuProps } from "./components/NdmspcUserMenu";
// What the app remembers in the browser, and the way back from it: the settings dialog, and the two
// helpers it is built on (the tour's memory, and the storage that holds it).
export { NdmspcSettingsDialog } from "./components/NdmspcSettings";
export type { NdmspcSettingsDialogProps } from "./components/NdmspcSettings";
export { clearAppStorage, listAppStorageKeys } from "./settings/local";
export {
  getTheme,
  getThemeState,
  initTheme,
  resolveTheme,
  setTheme,
  subscribeTheme,
  useNdmspcTheme,
} from "./theme";
export type { NdmspcResolvedTheme, NdmspcTheme, NdmspcThemeState } from "./theme";
export { NdmspcApp } from "./components/NdmspcApp";
export type { NdmspcAppProps } from "./components/NdmspcApp";

// Room link: honoring the room's own page URL (`?room=<id>&token=<hex>&access=level`)
// on load — entering the room, signing in first when a provider is configured.
export { NdmspcRoomLink } from "./components/NdmspcRoomLink";
export type { NdmspcRoomLinkProps, NdmspcRoomLinkValue } from "./components/NdmspcRoomLink";
export { randomUUID } from "./compatibility/cryptoCompatibility";
export { isLegacyWebXRRuntime } from "./compatibility/webxrCompatibility";

// Authentication: a framework-agnostic service plus optional React bindings and
// a ready-made user-info component. Each part can be imported on its own.
export { NdmspcAuthService } from "./auth";
export { authOptionsFromProviders } from "./auth";
export { buildNdmspcAuthConfig } from "./auth";
export type { NdmspcAuthEnvOptions } from "./auth";
export type {
  NdmspcAuthConfig,
  NdmspcAuthError,
  NdmspcAuthErrorCode,
  NdmspcAuthKind,
  NdmspcAuthListener,
  NdmspcAuthOption,
  NdmspcAuthProviderBase,
  NdmspcAuthProviderConfig,
  NdmspcAuthState,
  NdmspcAuthStatus,
  NdmspcIdentityProvider,
  NdmspcKeycloakProvider,
  NdmspcOidcProvider,
  NdmspcUserProfile,
  NdmspcUserProfileClaims,
  NdmspcX509Provider,
} from "./auth";
export { NdmspcAuthProvider, useNdmspcAuth } from "./react";
export type { NdmspcAuthApi, NdmspcAuthProviderProps } from "./react";
export { NdmspcLogin } from "./components/NdmspcLogin";
export type { NdmspcLoginProps } from "./components/NdmspcLogin";
export { NdmspcUserInfo } from "./components/NdmspcUserInfo";
export type { NdmspcUserInfoProps } from "./components/NdmspcUserInfo";

// Room management: a client for the ndmspc room router (the MCP endpoint
// `ndmspc-room-tui` drives), a polling service, React bindings and a component.
export {
  NdmspcRoomClient,
  NdmspcRoomError,
  NdmspcRoomService,
  ROOM_GONE_EVENT,
  roomBaseUrl,
  roomMcpEndpoint,
  roomPageUrl,
  roomServingUrl,
  roomServingWsUrl,
} from "./rooms";
export { useRoomLifecycle } from "./react/useRoomLifecycle";
export type { RoomLifecycleBaseline, RoomLifecycleEvent } from "./rooms";
export type {
  NdmspcRoomAccess,
  NdmspcRoomAccessLevel,
  NdmspcRoomBackup,
  NdmspcRoomBackupEntry,
  NdmspcRoomClientOptions,
  NdmspcRoomClose,
  NdmspcRoomCode,
  NdmspcRoomEntry,
  NdmspcRoomInfo,
  NdmspcRoomList,
  NdmspcRoomOpen,
  NdmspcRoomPhase,
  NdmspcRoomResources,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomState,
  NdmspcRoomStateSnapshot,
  NdmspcRoomStatus,
  NdmspcStatsPoint,
  NdmspcStatsRange,
  NdmspcStatsSummary,
  NdmspcStatsUser,
  NdmspcStatsWindow,
} from "./rooms";
export { useNdmspcRooms } from "./react";
export type { NdmspcRoomsApi } from "./react";
export { useOptionalNdmspcAuth } from "./react";
export { NdmspcRooms } from "./components/NdmspcRooms";
export type { NdmspcRoomsProps } from "./components/NdmspcRooms";
export { default as NdmspcStats } from "./components/NdmspcStats";
export type { NdmspcStatsProps } from "./components/NdmspcStats";

// Single room: one NDMSPC room's API + websocket, its MCP tool list and the
// component that ties them together. `rooms/` above drives the room *router*
// (many rooms); `room/` drives one room.
export { NdmspcWsClient, NdmspcWsRequestError } from "./room";
export { NdmspcRoomSession } from "./room";
export type { NdmspcRoomSessionOptions, NdmspcRoomSnapshot } from "./room";
export {
  defaultHandlers,
  roomApiBase,
  roomApiPath,
  roomIdOf,
  roomMcpUrl,
  roomRouterBaseOf,
  roomWsUrl,
} from "./room";
export type {
  NdmspcClientSample,
  NdmspcCombinationNode,
  NdmspcCombinations,
  NdmspcHandlerContext,
  NdmspcLogEntry,
  NdmspcMessageHandler,
  NdmspcRoomUrlOptions,
  NdmspcServerStats,
  NdmspcWorkspace,
  NdmspcWsClientInfo,
  NdmspcWsClientOptions,
  NdmspcWsError,
  NdmspcWsFrame,
  NdmspcWsPhase,
  NdmspcWsReply,
  NdmspcWsRequestOptions,
  NdmspcWsState,
} from "./room";
// Memory level: a room's RSS against its pod limit — warning at 75%, critical at 90% — the way the
// info panel colours it. `memoryReading` is that reading taken from a heartbeat payload, for a surface
// that shows the room's memory on its own (the room bar's warning chip).
export {
  DEFAULT_MEMORY_THRESHOLDS,
  MEMORY_CRITICAL_RATIO,
  MEMORY_WARNING_RATIO,
  memoryLevel,
  memoryPercent,
  memoryReading,
  memoryThresholdPercents,
  memoryThresholdsFromEnv,
} from "./room/memory";
export type { NdmspcMemoryLevel, NdmspcMemoryReading, NdmspcMemoryThresholds } from "./room/memory";

export { NdmspcMcpClient, NdmspcMcpError } from "./mcp";
export type {
  NdmspcMcpClientOptions,
  NdmspcMcpTool,
  NdmspcMcpToolResult,
  NdmspcTutorialStep,
} from "./mcp";
export { useNdmspcRoom } from "./react";
export type { NdmspcRoomApi, UseNdmspcRoomOptions } from "./react";
export {
  CpuChip,
  MemoryChip,
  NDMSPC_ROOM_DEFAULT_API_URL,
  NdmspcRoom,
  RoomMessageLog,
} from "./components/NdmspcRoom";
export type {
  CpuChipProps,
  MemoryChipProps,
  NdmspcRoomProps,
  RoomMessageLogProps,
} from "./components/NdmspcRoom";

// Tool panels: the room's MCP tools either as one flat list (`NdmspcMcpTools`)
// or grouped by name prefix behind a group picker (`NdmspcGroupTools`). Each is
// self-contained — give it an `apiUrl` and it opens its own connection — or hand
// it a room's session (`session=`) to share the room's one websocket. `mode`
// picks the transport: `"ws"` (default) or `"http"` (the MCP endpoint).
export { NdmspcGroupTools, NdmspcMcpTools } from "./components/NdmspcTools";
export type {
  NdmspcGroupToolsProps,
  NdmspcMcpToolsProps,
  NdmspcToolsBaseProps,
} from "./components/NdmspcTools";

// Combination tree: the session's action instances nested by dependency (an open,
// the reshapes under it, the maps under those), with the active combination marked.
// Hand it the room's session to share its one websocket.
export { NdmspcCombinationTree } from "./components/NdmspcCombinationTree";
export type {
  NdmspcCombinationDraft,
  NdmspcCombinationTreeProps,
} from "./components/NdmspcCombinationTree";

// Explorer: the combination tree beside the Inspector for the selected path — the manager for
// one or many combinations, and the form that creates the next step under a node.
export { NdmspcExplorer, NdmspcInspector, NdmspcRunDialog } from "./components/NdmspcExplorer";
export type {
  NdmspcExplorerProps,
  NdmspcInspectorProps,
  NdmspcRunDialogProps,
} from "./components/NdmspcExplorer";

// Action dialog: the modal form a tool opens through the `payload.dialog` envelope — its `schema` is
// rendered with the ordinary field vocabulary and its `action` is dispatched on submit. The browser's
// THnSparse projection picker is one such dialog, but nothing here knows about it.
export { default as NdmspcActionDialog } from "./components/NdmspcDialog/NdmspcActionDialog";
export type { NdmspcActionDialogProps } from "./components/NdmspcDialog/NdmspcActionDialog";
export type { NdmspcDialog } from "./dialog/types";
export {
  childTools,
  explorerTools,
  failureOf,
  rootTools,
  toolNameOf,
  withLiveDefaults,
} from "./explorer/actions";
export type { NdmspcRoomView } from "./explorer/state";
export { NdmspcMcpToolsStore, UNGROUPED_LABEL, groupTools, splitToolName } from "./tools";
export type {
  NdmspcMcpToolsSnapshot,
  NdmspcMcpToolsStoreOptions,
  NdmspcToolEntry,
  NdmspcToolGroup,
  NdmspcToolsMode,
  NdmspcToolsSource,
  NdmspcToolsStatus,
  NdmspcToolsView,
} from "./tools";
export { useHttpTools, useOwnedRoomTools, useProvidedRoomTools } from "./react";
export type { NdmspcToolsApi, UseHttpToolsOptions } from "./react";

// Viewport: a grid of pads, each pad holding tabs of renderable objects. The pad model and the
// renderer registry live in `src/lib/viewport`; a pad draws each object with the renderer its
// `kind` names (add one with `registerRenderer`). `NdmspcRenderers` is the catalogue that shows
// every renderer with a live sample.
// `NdmspcPadView` is the pads wired and managed — it owns a pad source, so hand it a `layout` (or
// plain `objects`) and optionally a room `session` to follow; `NdmspcViewport` is the grid beneath
// it, and `useNdmspcViewport` the way to hold the source yourself.
export { NdmspcPadView } from "./components/NdmspcPadView";
export type { NdmspcPadViewProps } from "./components/NdmspcPadView";
export { NdmspcPad, NdmspcRenderers, NdmspcViewport } from "./components/NdmspcViewport";
export type {
  NdmspcPadLayoutPatch,
  NdmspcPadProps,
  NdmspcRenderersProps,
  NdmspcViewportProps,
} from "./components/NdmspcViewport";
export {
  emptyLayout,
  findRenderer,
  layoutCells,
  NdmspcPadSource,
  padNumberOf,
  registerRenderer,
  renderers,
  sessionDispatcher,
  subscribeRenderers,
  useNdmspcViewport,
} from "./viewport";
export type {
  NdmspcActionReporter,
  NdmspcPad as NdmspcPadModel,
  NdmspcPadGrid,
  NdmspcPadLayout,
  NdmspcPadSnapshot,
  NdmspcPadSourceOptions,
  NdmspcPadTab,
  NdmspcRenderAction,
  NdmspcRenderHandlers,
  NdmspcRenderable,
  NdmspcRenderer,
  NdmspcRendererProps,
  NdmspcViewportApi,
  UseNdmspcViewportOptions,
} from "./viewport";

// A generic tree element: a nested structure a tool builds, drawn either in a pad (the `tree`
// renderer, `kind: "tree"`) or as a form field (the Inspector's `format: "tree"`). The model and the
// component are shared; only what a click means differs.
export { default as NdmspcTree } from "./components/NdmspcTree/NdmspcTree";
export type { NdmspcTreeProps } from "./components/NdmspcTree/NdmspcTree";
export { defaultOpenIds, isExpandable, nodesOf, readTree, visibleRows } from "./tree/model";
export type { NdmspcTree as NdmspcTreeModel, NdmspcTreeNode, TreeRow } from "./tree/model";

// ROOT TLatex rendered as display text (`#eta` → η, `p_{T}` → p with a subscript) — what a field whose
// schema names `format:"rootlatex"` uses, e.g. a `format:"table"` label built from an axis title.
export { rootLatex, rootLatexTokens } from "./text/rootLatex";
export type { RootLatexToken } from "./text/rootLatex";
// The app bar's brand: the mark plus a configurable text, inline markdown (e.g. a docs link).
export { NdmspcLogo } from "./components/NdmspcLogo";
export type { NdmspcLogoProps } from "./components/NdmspcLogo";

// Boot splash: an app-wide startup overlay driven by a small store, so any boot
// work — the auth redirect round-trip among others — can cover the viewport.
export { NdmspcBootSplash } from "./components/NdmspcBootSplash";
export {
  getBootSplashState,
  hideBootSplash,
  showBootSplash,
  subscribeBootSplash,
} from "./boot/bootSplash";
export type { NdmspcBootSplashOptions, NdmspcBootSplashState } from "./boot/bootSplash";

// Activity + notifications: the app-wide wait recorded for every websocket call the room session
// makes, and the toaster it reports a run's outcome to. Both are module-level stores — mount
// `NdmspcActivityOverlay` and `NdmspcNotifications` once, near the app root, beside the boot splash.
export { NdmspcActivityOverlay } from "./components/NdmspcActivityOverlay";
export type { NdmspcActivityOverlayProps } from "./components/NdmspcActivityOverlay";
export { NdmspcNotifications } from "./components/NdmspcNotifications";
export { beginActivity, getActivityState, subscribeActivity } from "./activity";
export type {
  NdmspcActivity,
  NdmspcActivityHandle,
  NdmspcActivityOptions,
  NdmspcActivityState,
} from "./activity";
export { ndmspcToasts, notify } from "./notifications";
export type { NdmspcNotice, NdmspcNoticeLevel } from "./notifications";

// Access denied: the app-wide screen shown when the server refused this user after sign-in — a
// deployment keeps an allowed-user list and this user is not on it. Mount `NdmspcAccessDenied` once,
// near the app root; the room session raises it from the server's own refusal and message.
export { NdmspcAccessDenied } from "./components/NdmspcAccessDenied";
export type { NdmspcAccessDeniedProps } from "./components/NdmspcAccessDenied";
export {
  USER_NOT_ALLOWED_CODE,
  accessDeniedOf,
  clearAccessDenied,
  getAccessDenied,
  showAccessDenied,
  subscribeAccessDenied,
} from "./access/accessDenied";
export type { NdmspcAccessDeniedState } from "./access/accessDenied";

// Tutorial: a first-access guided tour of the room workflow, plus a Help panel whose Tools tab is a
// reference generated from the room's `tools/list` (no tool is written into the UI). Mount
// `NdmspcTour` once near the app root, beside the boot splash and activity overlay. The steps, the
// catalogue and the store live in `src/lib/tour`; a step names a view and a `data-tour` anchor, and
// `onNavigate` switches to the step's view.
export { NdmspcHelpPanel, NdmspcTour, NdmspcTourTrigger } from "./components/NdmspcTour";
export type {
  NdmspcHelpPanelProps,
  NdmspcTourProps,
  NdmspcTourTriggerProps,
} from "./components/NdmspcTour";
export {
  actionOfTool,
  backTour,
  buildSteps,
  clearTourContext,
  closeHelp,
  countDraw,
  finishedTours,
  getTourState,
  groupOfTool,
  helpPointerSeen,
  helpPointerStep,
  helpTipSeen,
  markHelpPointerSeen,
  markHelpTipSeen,
  markTourFinished,
  markTourSeen,
  nextTour,
  openHelp,
  pathOfAction,
  setTourContext,
  startToolTour,
  startTour,
  stopTour,
  subscribeFinishedTour,
  subscribeTour,
  toolTourSteps,
  tourCatalogue,
  tourIdOf,
  tourSeen,
  tourSteps,
  WORKFLOW_TOUR_ID,
} from "./tour";
export type {
  NdmspcTourContext,
  NdmspcTourPlacement,
  NdmspcTourState,
  NdmspcTourStep,
  NdmspcTourTool,
  NdmspcTourToolField,
  NdmspcTourToolGroup,
} from "./tour";
