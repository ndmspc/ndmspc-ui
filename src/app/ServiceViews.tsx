/**
 * NDMSPC UI (demo app) — one component per service a tab can show.
 *
 * Each is handed the app-wide `AUTH_SERVICE`, so moving between tabs never
 * starts a second auth session. Every view is env-driven, as the library itself
 * reads no environment variables.
 */
import { Plug, RefreshCw, ScrollText, Unplug } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  NDMSPC_ROOM_DEFAULT_API_URL,
  NdmspcApp,
  NdmspcAuthProvider,
  NdmspcExplorer,
  NdmspcGroupTools,
  NdmspcLogin,
  NdmspcMcpTools,
  NdmspcPadSource,
  NdmspcPadView,
  NdmspcRoom,
  NdmspcStats,
  NdmspcViewport,
  RoomMessageLog,
  roomMcpUrl,
  roomWsUrl,
  useNdmspcRoom,
  useOptionalNdmspcAuth,
} from "@/lib";
import type { NdmspcPadLayout, NdmspcToolsMode, NdmspcWsPhase } from "@/lib";
// Internal primitives, reached the same way `@/lib/utils` is: this app ships in
// the library's own repo and is its sandbox, not a package consumer.
import { Button } from "@/lib/components/ui/button";
import { Input } from "@/lib/components/ui/input";
// The built-in renderers' samples, so the pad demo draws exactly what the catalogue draws.
import {
  JSROOT_SAMPLE,
  JSON_SAMPLE,
  LOG_SAMPLE,
  MARKDOWN_SAMPLE,
  MERMAID_SAMPLE,
  TREE_SAMPLE,
} from "@/lib/viewport/renderers/samples";
import { cn } from "@/lib/utils";
import { env } from "@/lib/utils/runtimeEnv";

import { AUTH_SERVICE } from "./services";
import type { NdmspcService } from "./services";
import { toolsViewFromEnv } from "./serviceList";
import SchemaFields from "@/lib/explorer/schemaFields";
import { defaultArguments } from "@/lib/tools/schema";

/** Room `/api` URL, for the views that talk to a single room. */
const ROOM_API_URL = env("VITE_NDMSPC_ROOM_API_URL") ?? NDMSPC_ROOM_DEFAULT_API_URL;

/** Which tool panel a room or the tools view shows. */
const ROOM_TOOLS_VIEW = toolsViewFromEnv(env("VITE_NDMSPC_ROOM_TOOLS_VIEW"));

/** The room-management view: the room list, and the room it swaps to on entry. */
export function RoomsView() {
  return (
    <NdmspcApp
      authService={AUTH_SERVICE}
      roomsBaseUrl={env("VITE_NDMSPC_ROOM_URL")}
      roomsRefreshSeconds={numberFromEnv(env("VITE_NDMSPC_ROOM_REFRESH_SECONDS"))}
      roomsVersionRows={numberFromEnv(env("VITE_NDMSPC_ROOM_VERSIONS"))}
      roomsAdmins={listFromEnv(env("VITE_NDMSPC_ROOM_ADMINS"))}
      roomsUser={env("VITE_NDMSPC_ANONYMOUS_USER")}
      roomToolsView={ROOM_TOOLS_VIEW}
      logLines={numberFromEnv(env("VITE_NDMSPC_LOG_LINES"))}
      logMessages={numberFromEnv(env("VITE_NDMSPC_LOG_MESSAGES"))}
      statsBaseUrl={env("VITE_NDMSPC_ROOM_URL") ?? ""}
      statsRefreshSeconds={numberFromEnv(env("VITE_NDMSPC_STATS_REFRESH_SECONDS"))}
      showUserInfo={false}
    />
  );
}

/**
 * The usage statistics view: the same pane the rooms view opens, on its own page.
 *
 * It is behind the same sign-in the other authenticated views use; the aggregate totals on the
 * landing page (`NdmspcLogin`'s strip) are the anonymous form of the same numbers.
 */
export function StatsView() {
  const content = <StatsPage />;
  if (AUTH_SERVICE === undefined) return content;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{content}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

function StatsPage() {
  const auth = useOptionalNdmspcAuth();
  return (
    <div className="h-full w-full overflow-auto p-4">
      <div className="mx-auto max-w-6xl">
        <NdmspcStats
          variant="page"
          baseUrl={env("VITE_NDMSPC_ROOM_URL")}
          getAuthHeaders={auth?.getAuthHeaders}
          refreshSeconds={numberFromEnv(env("VITE_NDMSPC_STATS_REFRESH_SECONDS"))}
        />
      </div>
    </div>
  );
}

/**
 * The single-room view: one room, its websocket and its tools. It opens
 * disconnected — the URL is there to be checked or changed, and `Connect` is
 * what opens the socket.
 */
export function RoomView() {
  const room = (
    <NdmspcRoom
      apiUrl={ROOM_API_URL}
      autoConnect={false}
      toolsView={ROOM_TOOLS_VIEW}
      logLines={numberFromEnv(env("VITE_NDMSPC_LOG_LINES"))}
      maxMessages={numberFromEnv(env("VITE_NDMSPC_LOG_MESSAGES"))}
      title="Room"
    />
  );
  // A build with no sign-in method has nothing to gate with: signing in is asked for only when there
  // is a method to ask with, and otherwise the view runs anonymously — which is the caller the router
  // accepts, and who `VITE_NDMSPC_ANONYMOUS_USER` names.
  if (AUTH_SERVICE === undefined) return room;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{room}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

/**
 * The schema view — every field kind the vocabulary supports, on one page.
 *
 * A diagnostic, not a demo: in a real form, a schema whose options never arrived and a widget that
 * drops them look identical, and nothing tells the two apart. Each sample here is the declaration the
 * server would send (`format`, `enum`, `items`, `title`, `hint`), the field it produces, and the value
 * that field emits as it is used — so a widget that misbehaves shows up as a wrong value, right beside
 * the declaration that asked for it.
 */
const SCHEMA_SAMPLES: readonly { name: string; note: string; property: Record<string, unknown> }[] =
  [
    {
      name: "select",
      note: "format select + enum",
      property: {
        type: "string",
        format: "select",
        title: "Select",
        enum: ["V", "VE", "D"],
        default: "V",
      },
    },
    {
      name: "selectEmpty",
      note: "format select with NO enum — the empty case, made visible",
      property: { type: "string", format: "select", title: "Select (no options)" },
    },
    {
      name: "multiselect",
      note: "format multiselect + items.enum",
      property: {
        type: "array",
        format: "multiselect",
        title: "Multi-select",
        items: { type: "string", enum: ["phi", "eta", "pt"] },
        default: ["phi"],
      },
    },
    {
      name: "multiselectCheckbox",
      note: 'multiselect with a render "checkbox" hint',
      property: {
        type: "array",
        format: "multiselect",
        render: "checkbox",
        title: "Multi-select (checkboxes)",
        items: { type: "string", enum: ["a", "b", "c"] },
      },
    },
    {
      name: "levels",
      note: "array of array of integer — the levels editor",
      property: {
        type: "array",
        title: "Levels",
        description: "A nested array of integers representing levels.",
        items: { type: "array", items: { type: "integer" } },
        default: [[0], [1, 2]],
      },
    },
    {
      name: "integers",
      note: "array of integer — a list of numbers",
      property: {
        type: "array",
        title: "List of integers",
        items: { type: "integer" },
        default: [1, 2, 3],
      },
    },
    {
      name: "strings",
      note: "array of string — a list of names",
      property: {
        type: "array",
        title: "List of strings",
        items: { type: "string" },
        default: ["phi"],
      },
    },
    {
      name: "boolean",
      note: "boolean — a checkbox",
      property: { type: "boolean", title: "Boolean", description: "A checkbox." },
    },
    { name: "number", note: "number", property: { type: "number", title: "Number", default: 1 } },
    {
      name: "string",
      note: "string",
      property: { type: "string", title: "String", default: "hello" },
    },
    {
      name: "tree",
      note: 'format "tree" + nodes — a tree picker whose value is the picked node id',
      property: {
        type: "string",
        format: "tree",
        title: "Object",
        default: "hpx",
        nodes: [
          { id: "hpx", label: "hpx;1", detail: "TH1F" },
          { id: "hprof", label: "hprof;1", detail: "TH1F" },
          {
            id: "ntuple",
            label: "ntuple;1",
            detail: "TNtuple",
            children: [
              { id: "ntuple/px", label: "px", detail: "px/F" },
              { id: "ntuple/py", label: "py", detail: "py/F" },
            ],
          },
        ],
      },
    },
    {
      name: "object",
      note: "object — the JSON fallback",
      property: { type: "object", title: "Object (JSON box)", default: { a: 1 } },
    },
  ];

/** One form over every sample, with a root hint so the form-level line is shown too. */
const SCHEMA_SAMPLE_FORM: Record<string, unknown> = {
  type: "object",
  hint: "A schema root hint, drawn above the fields — the reshape form lists its axes and bins this way.",
  properties: Object.fromEntries(SCHEMA_SAMPLES.map((sample) => [sample.name, sample.property])),
};

export function SchemaView() {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    defaultArguments(SCHEMA_SAMPLE_FORM),
  );

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <h2 className="text-[11px] tracking-wide text-muted-foreground uppercase">
        Schema playground
      </h2>
      <p className="mt-1 mb-3 max-w-3xl text-[11px] text-muted-foreground">
        Every field kind the vocabulary supports, with the declaration that produced it and the
        value it emits. A select with nothing to select is a schema (or merge) problem rather than a
        widget one, and the two are indistinguishable in a real form.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-sm border border-border/20 p-3">
          <SchemaFields schema={SCHEMA_SAMPLE_FORM} values={values} onChange={setValues} />
        </div>
        <div className="space-y-2">
          <div className="rounded-sm border border-border/20 bg-muted/10 p-2">
            <div className="text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
              Values it emits
            </div>
            <pre className="mt-1 overflow-auto text-[10px]">{JSON.stringify(values, null, 2)}</pre>
          </div>
          {SCHEMA_SAMPLES.map((sample) => (
            <details key={sample.name} className="rounded-sm border border-border/20 p-2">
              <summary className="cursor-pointer text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
                {sample.name} — {sample.note}
              </summary>
              <pre className="mt-1 overflow-auto text-[10px]">
                {JSON.stringify(sample.property, null, 2)}
              </pre>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The pad view — the library's `NdmspcPadView` on its own: one pad (`pad1`) with a tab per renderer
 * kind, so each renderer is seen over a self-contained object and no room is needed. An object's
 * click lands in the view's own action log — the same action a view wired to a room would send on —
 * and the view's own **Load defaults** puts the samples back.
 */
export function PadView() {
  const [playground, setPlayground] = useState(false);

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <span className="text-[11px] tracking-wide text-muted-foreground uppercase">Pad</span>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
          jsroot · log · json · markdown · mermaid · tree · renderers
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-pressed={playground}
          title="Paste a payload and see the pads it asks for"
          onClick={() => setPlayground((on) => !on)}
        >
          {playground ? "Samples" : "Playground"}
        </Button>
      </div>
      {playground ? (
        <PadPlayground />
      ) : (
        <NdmspcPadView
          layout={demoLayout()}
          showActions
          // The demo's grid is remembered too, so a reload keeps the shape you were looking at.
          storageKey="ndmspc.pads.demo"
          empty="No pads."
        />
      )}
    </div>
  );
}

/**
 * A payload to start from: two pads, two renderers, and a label each — the envelope contract in one
 * screen. A tool author edits this to see what their own payload would draw.
 */
const PLAYGROUND_FIXTURE = `{
  "pad": [
    { "pad": "pad1", "kind": "markdown", "label": "Notes",
      "value": "# Hello\\n\\nA rendered object is a **{ kind, value }** pair." },
    { "pad": "pad2", "kind": "log", "label": "Log",
      "value": ["first line", "second line"] }
  ]
}`;

/**
 * The payload playground: paste a payload, see the pads it asks for.
 *
 * It uses the same envelope a server writes, through the same source a room feeds — so a tool can be
 * shaped here without a session, a room, or any change to the UI, which is the whole point of the
 * contract.
 */
function PadPlayground() {
  const [source] = useState(() => {
    const created = new NdmspcPadSource();
    try {
      created.handle(JSON.parse(PLAYGROUND_FIXTURE));
    } catch {
      // The fixture is ours; if it ever stops parsing, the empty state says so plainly.
    }
    return created;
  });
  const [text, setText] = useState(PLAYGROUND_FIXTURE);
  const [error, setError] = useState("");
  const snapshot = useSyncExternalStore(source.subscribe, source.getState, source.getState);

  const render = () => {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    // A fresh look each time, so a paste does not pile up on the last one.
    source.clear();
    source.handle(payload);
    setError("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1 border-b border-border p-2">
        <textarea
          value={text}
          spellCheck={false}
          aria-label="Payload"
          onChange={(event) => setText(event.target.value)}
          className="h-32 w-full resize-y rounded-lg border border-border bg-muted/20 p-2 font-mono text-[11px] outline-none focus-visible:border-ring"
        />
        <div className="flex items-center gap-2">
          <Button type="button" size="xs" onClick={render}>
            Render
          </Button>
          {error === "" ? (
            <span className="truncate text-[11px] text-muted-foreground">
              a payload with a `pad` envelope — one, or a list of them
            </span>
          ) : (
            <span className="truncate text-[11px] text-destructive" title={error}>
              {error}
            </span>
          )}
        </div>
      </div>
      <NdmspcViewport
        layout={snapshot.layout}
        empty="Nothing to show — paste a payload and press Render."
      />
    </div>
  );
}

/** The demo layout: one pad, a tab per renderer kind (the objects the catalogue also draws). */
function demoLayout(): NdmspcPadLayout {
  return {
    pads: [
      {
        id: "pad1",
        title: "pad1",
        tabs: [
          { id: "jsroot", label: "jsroot", objects: [JSROOT_SAMPLE] },
          { id: "log", label: "Log", objects: [LOG_SAMPLE] },
          { id: "json", label: "JSON", objects: [JSON_SAMPLE] },
          { id: "markdown", label: "Markdown", objects: [MARKDOWN_SAMPLE] },
          { id: "mermaid", label: "Mermaid", objects: [MERMAID_SAMPLE] },
          { id: "tree", label: "Tree", objects: [TREE_SAMPLE] },
          { id: "renderers", label: "Renderers", objects: [{ kind: "renderers", value: null }] },
        ],
      },
    ],
  };
}

/**
 * The browser view — the Explorer scoped to the browser tool, and nothing else.
 *
 * A browser is the general analysis view with the `browser` group pinned: connect to a room that runs
 * `toolBrowser.C`, and the Explorer's open step takes a file (the tool's default is pre-filled) and its
 * browse step shows the file's tree. There is no browser-specific UI here — the connection chrome, and
 * the same `NdmspcExplorer` a room shows.
 */
export function BrowserView() {
  const [draftUrl, setDraftUrl] = useState(ROOM_API_URL);
  const { session, connect, disconnect, connected, phase } = useNdmspcRoom({
    apiUrl: draftUrl,
    autoConnect: false,
  });
  const busy = phase === "connecting" || phase === "authenticating";

  const view = (
    <div className="flex h-full w-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Input
          value={draftUrl}
          disabled={connected || busy}
          onChange={(event) => setDraftUrl(event.target.value)}
          aria-label="Room API URL"
          placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
          className="max-w-md"
        />
        {connected || busy ? (
          <Button type="button" variant="outline" size="sm" onClick={disconnect} title="Disconnect">
            <Unplug className="h-3.5 w-3.5" />
            Disconnect
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={connect} title="Connect">
            <Plug className="h-3.5 w-3.5" />
            Connect
          </Button>
        )}
        <span
          className="ml-auto truncate font-mono text-[10px] text-muted-foreground"
          title={roomWsUrl(draftUrl)}
        >
          {roomWsUrl(draftUrl)}
        </span>
      </div>
      <NdmspcExplorer
        session={session}
        group="browser"
        title="Browser"
        padsEmpty="Open a ROOT file to draw from it."
      />
    </div>
  );

  if (AUTH_SERVICE === undefined) return view;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin>{view}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

/**
 * The tool panel on its own — the library component mounted at app level, behind
 * the same auth gate the other views have, with the chrome a room would
 * otherwise provide.
 */
export function ToolsView({ service }: { service: NdmspcService }) {
  const tools = <ToolsWorkspace initialMode={service.mode ?? "ws"} />;
  // The same as the room view above: without a method to sign in with, there is no gate to pass.
  if (AUTH_SERVICE === undefined) return tools;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{tools}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

/**
 * Where to point the panel and how to reach it.
 *
 * Websocket mode owns a room session, so it shows what a room shows: the
 * connection state, Connect/Disconnect and the websocket messages. HTTP mode has
 * no connection to open or close — the panel lists and invokes per request — so
 * it keeps only the URL (applied with Enter) and the transport.
 *
 * It opens disconnected either way: nothing is dialled until `Connect` (or the
 * URL field's Enter) asks for it.
 */
function ToolsWorkspace({ initialMode }: { initialMode: NdmspcToolsMode }) {
  const auth = useOptionalNdmspcAuth();
  const bearerToken = auth?.token ?? null;
  const getAuthHeaders = auth?.getAuthHeaders;

  const [mode, setMode] = useState<NdmspcToolsMode>(initialMode);
  const [draftUrl, setDraftUrl] = useState(ROOM_API_URL);
  const [activeUrl, setActiveUrl] = useState(ROOM_API_URL);
  const [showLogs, setShowLogs] = useState(false);
  const [wantConnection, setWantConnection] = useState(false);
  /** Bumped to remount the panel, which lists the tools again. */
  const [listGeneration, setListGeneration] = useState(0);
  /** Whether the user has asked for the HTTP list yet; until then: a hint. */
  const [httpListing, setHttpListing] = useState(false);

  const {
    session,
    connect: openSocket,
    disconnect: closeSocket,
    connected,
    phase,
    clients,
    messages,
  } = useNdmspcRoom({
    apiUrl: activeUrl,
    bearerToken,
    getAuthHeaders,
    autoConnect: false,
  });

  // Connects the session in hand — including one just rebuilt for a new URL,
  // which is what makes applying a URL connect rather than leave it idle.
  useEffect(() => {
    if (wantConnection) openSocket();
  }, [wantConnection, openSocket]);

  /**
   * What the URL field's Enter (and the toolbar button) does, per transport:
   * websocket mode connects, HTTP mode has nothing to open and asks for the list
   * instead. Neither ever opens a socket it does not show.
   */
  const submit = () => {
    const next = draftUrl.trim();
    if (next === "") return;
    if (isWebSocket) {
      if (next === activeUrl) openSocket();
      else setActiveUrl(next);
      setWantConnection(true);
      return;
    }
    if (next === activeUrl) getList();
    else {
      setHttpListing(true);
      setActiveUrl(next);
    }
  };

  const disconnect = () => {
    setWantConnection(false);
    closeSocket();
  };

  const selectMode = (next: NdmspcToolsMode) => {
    if (next === mode) return;
    setMode(next);
    if (next !== "http") return;
    // The tools belong to the transport they came from, and the session drops
    // them when its socket goes down, so leaving websocket closes the socket.
    // HTTP then starts on its hint rather than fetching behind the user's back.
    disconnect();
    setHttpListing(false);
  };

  const isWebSocket = mode === "ws";
  // HTTP lists on mount, so asking for the tools is mounting the panel: until
  // then the view offers the hint instead of a list nobody requested.
  const getList = () => {
    setHttpListing(true);
    setListGeneration((count) => count + 1);
  };
  const busy = phase === "connecting" || phase === "authenticating";
  // A websocket, live or being established, locks the URL: disconnect to change
  // it. HTTP holds no connection, so its URL stays editable.
  const connectionActive = isWebSocket && (connected || busy);
  const endpoint = isWebSocket ? roomWsUrl(activeUrl) : roomMcpUrl(activeUrl);

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Input
          value={draftUrl}
          disabled={connectionActive}
          onChange={(event) => setDraftUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
          }}
          placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
          aria-label="Room API URL"
          className="max-w-md"
        />
        {/* HTTP has nothing to connect: the panel opens a request per action, so
            the button asks for the tool list instead. */}
        {isWebSocket ? (
          <>
            {connected || busy ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={disconnect}
                title="Disconnect"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={submit} title="Connect">
                <Plug className="h-3.5 w-3.5" />
                Connect
              </Button>
            )}
            <ConnectionChip phase={phase} clients={clients} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowLogs(true)}
              title="Show the websocket messages"
              aria-pressed={showLogs}
            >
              <ScrollText className="h-3.5 w-3.5" />
              Logs
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={getList}
            title="Fetch the tool list"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Get list
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Transport">
          <Button
            type="button"
            size="sm"
            variant={isWebSocket ? "default" : "outline"}
            aria-pressed={isWebSocket}
            onClick={() => selectMode("ws")}
          >
            WebSocket
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isWebSocket ? "outline" : "default"}
            aria-pressed={!isWebSocket}
            onClick={() => selectMode("http")}
          >
            HTTP
          </Button>
        </div>
        <span className="w-full truncate text-[11px] text-muted-foreground" title={endpoint}>
          {isWebSocket ? "socket" : "POST"} {endpoint || "—"}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* HTTP shows the hint until the list is asked for: the panel lists on
            mount, so mounting it is what fetches. */}
        {!isWebSocket && !httpListing ? (
          <p className="p-4 text-xs text-muted-foreground">
            Press <span className="font-medium text-foreground">Get list</span> to fetch the
            room&apos;s tools over HTTP.
          </p>
        ) : ROOM_TOOLS_VIEW === "mcp" ? (
          <NdmspcMcpTools
            key={listGeneration}
            apiUrl={activeUrl}
            session={session}
            mode={mode}
            showRefresh
            title="Tools"
          />
        ) : (
          <NdmspcGroupTools
            key={listGeneration}
            apiUrl={activeUrl}
            session={session}
            mode={mode}
            showRefresh
            title="Tools"
          />
        )}
      </div>

      {showLogs ? <RoomMessageLog messages={messages} onClose={() => setShowLogs(false)} /> : null}
    </div>
  );
}

/** The connection state, as the room's toolbar shows it. */
function ConnectionChip({ phase, clients }: { phase: NdmspcWsPhase; clients: number | null }) {
  const ready = phase === "ready";
  const busy = phase === "connecting" || phase === "authenticating";
  const label = busy
    ? phase
    : ready
      ? "connected"
      : phase === "auth_error"
        ? "sign-in required"
        : "disconnected";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border/40 bg-muted/40 px-2 py-0.5 text-[11px]",
        ready
          ? "text-emerald-600"
          : phase === "auth_error"
            ? "text-destructive"
            : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          ready
            ? "bg-emerald-500"
            : busy
              ? "bg-amber-500"
              : phase === "auth_error"
                ? "bg-destructive"
                : "bg-muted-foreground",
        )}
      />
      {label}
      {ready && clients !== null ? (
        <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 px-1 text-[9px] font-bold text-emerald-600">
          {clients}
        </span>
      ) : null}
    </span>
  );
}

/** Parses an optional numeric env var; `undefined` keeps the library default. */
function numberFromEnv(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parses an optional comma-separated env var; `undefined` keeps the library default. */
function listFromEnv(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return entries.length === 0 ? undefined : entries;
}
