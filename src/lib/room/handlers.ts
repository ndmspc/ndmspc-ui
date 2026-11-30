/**
 * NDMSPC UI — single-room websocket message handlers.
 *
 * Most events from an NDMSPC room are handled the same way (connection info,
 * heartbeats, client lists). The built-in handlers below cover those; a tool
 * that needs something extra registers its own {@link NdmspcMessageHandler},
 * which is consulted before the built-ins (see {@link NdmspcWsClientOptions}).
 */
import type { NdmspcDialog, NdmspcDialogTab } from "../dialog/types";
import type { NdmspcRenderAction } from "../viewport/types";
import type {
  NdmspcClientSample,
  NdmspcCombinations,
  NdmspcHandlerContext,
  NdmspcMessageHandler,
  NdmspcSessionRef,
  NdmspcWorkspace,
  NdmspcWsClientInfo,
  NdmspcWsFrame,
  NdmspcWsRole,
} from "./types";

/** Reads the allowlist role a frame reports (`"owner"`/`"guest"`), or null when it says nothing. */
export function wsRoleOf(payload: Record<string, unknown>): NdmspcWsRole | null {
  const role = payload["role"];
  return role === "owner" || role === "guest" ? role : null;
}

/** How long a client-count sample is kept in the trend. */
const HISTORY_WINDOW_MS = 5 * 60 * 1000;

/** Appends a count sample to the trend, dropping the ones that fell out of the window. */
function withSample(
  history: NdmspcClientSample[],
  count: number | null,
  now: number,
): NdmspcClientSample[] | null {
  if (count === null) return null;
  const kept = history.filter((sample) => now - sample.timestamp <= HISTORY_WINDOW_MS);
  return [...kept, { timestamp: now, count }];
}

/** Reads `payload` as an object (or an empty one). */
function payloadOf(frame: NdmspcWsFrame): Record<string, unknown> {
  const payload = frame.payload;
  return typeof payload === "object" && payload !== null && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Reads the `users` array the client events carry. */
function clientListOf(value: unknown): NdmspcWsClientInfo[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): NdmspcWsClientInfo => {
      const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<
        string,
        unknown
      >;
      const wsId = asNumber(item["wsId"]) ?? -1;
      const username = typeof item["username"] === "string" ? item["username"] : "";
      const connectedAt = asNumber(item["connectedAt"]);
      return connectedAt === null ? { wsId, username } : { wsId, username, connectedAt };
    })
    .filter((client) => client.wsId >= 0 && client.username !== "");
}

function matchesEvent(event: string): (frame: NdmspcWsFrame) => boolean {
  return (frame) => frame.event === event;
}

/** `welcome`: this client's `wsId` and username. */
const welcomeHandler: NdmspcMessageHandler = {
  name: "welcome",
  match: matchesEvent("welcome"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const wsId = asNumber(payload["wsId"]);
    const username = typeof payload["username"] === "string" ? payload["username"] : "";
    const role = wsRoleOf(payload);
    ctx.patch({
      ...(wsId === null ? {} : { selfId: wsId }),
      ...(username === "" ? {} : { username }),
      ...(role === null ? {} : { role }),
    });
  },
};

/** `heartbeat`: clients, server start time and the last-heartbeat clock. */
const heartbeatHandler: NdmspcMessageHandler = {
  name: "heartbeat",
  match: matchesEvent("heartbeat"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const clients = asNumber(payload["clients"]);
    const serverStartedAt = asNumber(payload["serverStartedAt"]);
    const clientList = clientListOf(payload["users"]);
    const now = Date.now();
    const clientHistory = withSample(ctx.state.clientHistory, clients, now);
    ctx.patch({
      lastHeartbeat: now,
      heartbeat: payload,
      ...(clients === null ? {} : { clients }),
      ...(clientHistory === null ? {} : { clientHistory }),
      ...(serverStartedAt === null ? {} : { serverStartedAt }),
      ...(clientList.length === 0 ? {} : { clientList }),
    });
  },
};

/** `clients`: the client count and list. */
const clientsHandler: NdmspcMessageHandler = {
  name: "clients",
  match: matchesEvent("clients"),
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const count = asNumber(payload["count"]);
    const clientList = clientListOf(payload["users"]);
    const clientHistory = withSample(ctx.state.clientHistory, count, Date.now());
    ctx.patch({
      ...(count === null ? {} : { clients: count }),
      ...(clientHistory === null ? {} : { clientHistory }),
      ...(clientList.length === 0 ? {} : { clientList }),
    });
  },
};

/**
 * Reads `payload.combinations` from an `ngnt` frame, or null when it carries none (most `ngnt`
 * frames carry a map/spectra/content update, not the tree).
 */
function combinationsOf(payload: Record<string, unknown>): NdmspcCombinations | null {
  const combinations = payload["combinations"];
  if (typeof combinations !== "object" || combinations === null || Array.isArray(combinations)) {
    return null;
  }
  const entry = combinations as Record<string, unknown>;
  const active = Array.isArray(entry["active"])
    ? entry["active"].filter((id): id is string => typeof id === "string")
    : [];
  const roots = Array.isArray(entry["roots"])
    ? (entry["roots"] as NdmspcCombinations["roots"])
    : [];
  return { active, roots };
}

/** True for a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the workspace schema out of a frame, or null when it carries none.
 *
 * The dispatch broadcast nests it as `payload.workspace.schema.properties` (one schema per action,
 * keyed by short name, carrying the server's live defaults); a `health` POST sends the raw
 * properties map instead, and a map drill-down sends a single action's schema — both read as the
 * same thing here.
 */
function workspaceOf(payload: Record<string, unknown>): NdmspcWorkspace | null {
  const workspace = payload["workspace"];
  if (!isRecord(workspace)) return null;

  const schema = isRecord(workspace["schema"]) ? workspace["schema"] : null;
  const source = schema !== null ? schema["properties"] : workspace;
  if (!isRecord(source)) return null;

  const properties: Record<string, Record<string, unknown>> = {};
  for (const [key, value] of Object.entries(source)) {
    if (isRecord(value)) properties[key] = value;
  }
  // Nothing usable in this frame (e.g. a frame that only carries the tree): leave the defaults be.
  if (Object.keys(properties).length === 0) return null;

  const group =
    schema !== null && typeof schema["group"] === "string" ? schema["group"] : undefined;
  const session =
    schema !== null && typeof schema["session"] === "string" ? schema["session"] : undefined;
  return {
    ...(group === undefined ? {} : { group }),
    ...(session === undefined ? {} : { session }),
    properties,
  };
}

/**
 * Reads `payload.dialog` — a form a tool asked the UI to open — or null when the frame carries none.
 *
 * The envelope is `{title, schema, action, options}`: `schema` is rendered as a form and `action`
 * (the same shape a click carries) is dispatched on submit, with the form's values merged in.
 */
function dialogOf(payload: Record<string, unknown>): NdmspcDialog | null {
  const dialog = payload["dialog"];
  if (!isRecord(dialog)) return null;
  const schema = dialog["schema"];
  if (!isRecord(schema)) return null;
  const action = renderActionOf(dialog["action"]);
  if (action === null) return null;

  const title = typeof dialog["title"] === "string" ? dialog["title"] : undefined;
  const options = isRecord(dialog["options"]) ? dialog["options"] : undefined;
  // What the dialog offers when it offers more than one thing to do; none means one form, as before.
  const tabs = tabsOf(dialog["tabs"]);
  // The action that previews the dialog's macro, when it names one: a tab may name its own instead.
  const macro =
    typeof dialog["macro"] === "string" && dialog["macro"] !== "" ? dialog["macro"] : undefined;
  // The action that rebuilds the form from its values (a `refresh` field changed), and what the rebuilt
  // form is — plus the tab to stay on, since the tool re-sends the whole dialog.
  const refresh = renderActionOf(dialog["refresh"]) ?? undefined;
  const revision = typeof dialog["revision"] === "string" ? dialog["revision"] : undefined;
  const active = typeof dialog["active"] === "string" ? dialog["active"] : undefined;
  // The combination it was opened from: the session its form belongs to, whatever the room is showing now.
  const path = Array.isArray(dialog["path"])
    ? dialog["path"].filter((id): id is string => typeof id === "string")
    : undefined;
  return {
    ...(title === undefined ? {} : { title }),
    schema,
    action,
    ...(tabs === undefined ? {} : { tabs }),
    ...(options === undefined ? {} : { options }),
    ...(macro === undefined ? {} : { macro }),
    ...(refresh === undefined ? {} : { refresh }),
    ...(revision === undefined ? {} : { revision }),
    ...(active === undefined ? {} : { active }),
    ...(path === undefined || path.length === 0 ? {} : { path }),
  };
}

/** One click-style action (`{method, path, contentType?, payload?}`), or null when it is not one. */
function renderActionOf(value: unknown): NdmspcRenderAction | null {
  if (!isRecord(value) || typeof value["path"] !== "string") return null;
  return {
    type: "http",
    method: typeof value["method"] === "string" ? value["method"] : "POST",
    path: value["path"],
    ...(typeof value["contentType"] === "string" ? { contentType: value["contentType"] } : {}),
    ...(isRecord(value["payload"]) ? { payload: value["payload"] } : {}),
  };
}

/** A dialog's `tabs`: each a label, and optionally its own form, submit and submit label. */
function tabsOf(value: unknown): NdmspcDialogTab[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tabs: NdmspcDialogTab[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry["label"] !== "string" || entry["label"] === "") continue;
    const schema = isRecord(entry["schema"]) ? entry["schema"] : undefined;
    const action = renderActionOf(entry["action"]) ?? undefined;
    const submit = typeof entry["submit"] === "string" ? entry["submit"] : undefined;
    // What the tab asks to preview its macro: an action of its own, so the dialog needs to know nothing
    // about what makes one (see `NdmspcDialogTab.macro`).
    const macro =
      typeof entry["macro"] === "string" && entry["macro"] !== "" ? entry["macro"] : undefined;
    tabs.push({
      label: entry["label"],
      ...(schema === undefined ? {} : { schema }),
      ...(action === undefined ? {} : { action }),
      ...(submit === undefined ? {} : { submit }),
      ...(macro === undefined ? {} : { macro }),
    });
  }
  return tabs.length > 0 ? tabs : undefined;
}

/**
 * Reads `payload.workspaces` — every group's schemas, kept apart — as the join frame carries it, or
 * null when the frame does not.
 *
 * A group's schemas belong to that group, and two groups may publish the same short key (`open`): the
 * flat `payload.workspace.schema` is one map labelled with a single group, so a client that used it
 * would file every group's keys under that one - the browser taking the file the analysis tool had
 * open for its own default.
 */
function workspacesOf(payload: Record<string, unknown>): Record<string, NdmspcWorkspace> | null {
  const all = payload["workspaces"];
  if (!isRecord(all)) return null;

  const out: Record<string, NdmspcWorkspace> = {};
  for (const [group, value] of Object.entries(all)) {
    if (!isRecord(value)) continue;
    const properties: Record<string, Record<string, unknown>> = {};
    for (const [key, schema] of Object.entries(value)) {
      if (isRecord(schema)) properties[key] = schema;
    }
    if (Object.keys(properties).length > 0) out[group] = { group, properties };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Reads `payload.sessionWorkspaces` — every session's schemas, kept apart — as the join frame carries
 * it, or null when the frame does not.
 *
 * A session is one open file and its steps. Two sessions of one tool both publish a short key
 * (`open`), so a client that filed them together would open one session on the other's file - which
 * is exactly what several live sessions are for.
 */
function sessionWorkspacesOf(
  payload: Record<string, unknown>,
): Record<string, NdmspcWorkspace> | null {
  const all = payload["sessionWorkspaces"];
  if (!isRecord(all)) return null;

  const out: Record<string, NdmspcWorkspace> = {};
  for (const [session, value] of Object.entries(all)) {
    if (!isRecord(value)) continue;
    const properties: Record<string, Record<string, unknown>> = {};
    for (const [key, schema] of Object.entries(value)) {
      if (isRecord(schema)) properties[key] = schema;
    }
    if (Object.keys(properties).length > 0) out[session] = { session, properties };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** The room's active session and its session list, as a frame reports them. */
function sessionsOf(payload: Record<string, unknown>): {
  activeSession?: string;
  sessions?: NdmspcSessionRef[];
} {
  const active = payload["session"];
  const list = payload["sessions"];
  // A drawing names the session it drew *in* for the client's routing, not the room's choice — the
  // same rule the group follows — so adopting it would yank every client onto the drawing session.
  const drawing = payload["pad"] !== undefined;
  return {
    ...(typeof active === "string" && active !== "" && !drawing ? { activeSession: active } : {}),
    ...(Array.isArray(list)
      ? {
          sessions: list
            .filter(isRecord)
            .map((one) => ({
              id: typeof one["id"] === "string" ? one["id"] : "",
              group: typeof one["group"] === "string" ? one["group"] : "",
              label: typeof one["label"] === "string" ? one["label"] : "",
              hash: typeof one["hash"] === "string" ? one["hash"] : "",
            }))
            .filter((one) => one.id !== ""),
        }
      : {}),
  };
}

/**
 * `ngnt`: the session's combination tree (the instances created and the active path) and the live
 * workspace schema, whose `default`s are what the Inspector's forms start from.
 */
const ngntHandler: NdmspcMessageHandler = {
  name: "message",
  // A live draw arrives as `message`; the state a client is sent when it joins arrives as `ngnt`
  // (see NHttpServer::SessionState). Both carry the same shape, so both are read here — without the
  // second a client that joins an existing room would show an empty tree and empty pads.
  match: (frame) => frame.event === "message" || frame.event === "ngnt",
  handle: (frame, ctx: NdmspcHandlerContext) => {
    const payload = payloadOf(frame);
    const combinations = combinationsOf(payload);
    const workspace = workspaceOf(payload);
    const perGroup = workspacesOf(payload);
    const perSession = sessionWorkspacesOf(payload);
    // A form a tool asked the UI to open (the browser's THnSparse projection dialog, say).
    const dialog = dialogOf(payload);
    // The room's active session and its session list - the `session` action's broadcast carries both.
    const active = sessionsOf(payload);
    // The room's tool group, read before the "nothing to do" test because the `group` action's
    // broadcast carries neither a tree nor a workspace. A frame that draws (`pad`) names the group it
    // drew *in* for the viewport's routing, not the room's choice — reading that as a choice would let
    // a replayed draw (a room waking) yank every client onto the group that drew.
    const roomGroup =
      payload["pad"] === undefined && typeof payload["group"] === "string" ? payload["group"] : "";
    if (
      combinations === null &&
      workspace === null &&
      perGroup === null &&
      perSession === null &&
      dialog === null &&
      roomGroup === "" &&
      active.activeSession === undefined &&
      active.sessions === undefined
    ) {
      return;
    }

    // A frame may carry only some of the actions' schemas, so a workspace is merged into what is
    // already known for **its group** rather than replacing it. Groups are kept apart because two of
    // them can publish the same short key (`ngnt/open`, `browser/open`): one shared map would hand a
    // group the other's live default, so the browser would open on the file ngnt had opened.
    let workspaces: Record<string, NdmspcWorkspace> | undefined;
    if (perGroup !== null || perSession !== null) {
      // The join frame carries every group's and every session's schemas, kept apart by the server
      // (see SessionState). It replaces the flat `workspace.schema`, whose one label would file every
      // group's - and every session's - keys under whichever wrote last.
      workspaces = { ...ctx.state.workspaces };
      for (const [group, entry] of Object.entries(perGroup ?? {})) {
        // The key **is** the group, and the entry has to say so: a tool's live schema is only its own
        // group's (two groups may publish the same short name, `alpha/open` and `beta/open`), and a reader
        // that cannot tell which group a workspace belongs to would hand a form the other one's fields.
        workspaces[group] = {
          ...entry,
          group,
          properties: { ...(workspaces[group]?.properties ?? {}), ...entry.properties },
        };
      }
      for (const [session, entry] of Object.entries(perSession ?? {})) {
        workspaces[session] = {
          ...entry,
          properties: { ...(workspaces[session]?.properties ?? {}), ...entry.properties },
        };
      }
    } else if (workspace !== null) {
      // Keyed by the session it belongs to when the frame names one - two sessions of a tool publish
      // the same short key (`open`), and each must keep its own - else by its group.
      const key = workspace.session ?? workspace.group ?? "";
      const known = ctx.state.workspaces[key];
      workspaces = {
        ...ctx.state.workspaces,
        [key]: {
          ...workspace,
          properties: { ...(known?.properties ?? {}), ...workspace.properties },
        },
      };
    }

    // A session the room no longer holds takes its schemas with it: they are its open file, its tree and
    // its form defaults, and keeping them is what left the Inspector showing a cleared session.
    if (active.sessions !== undefined) {
      const live = new Set(active.sessions.map((one) => one.id));
      const gone = ctx.state.sessions.map((one) => one.id).filter((id) => !live.has(id));
      if (gone.length > 0) {
        const base = workspaces ?? ctx.state.workspaces;
        workspaces = Object.fromEntries(
          Object.entries(base).filter(([key]) => !gone.includes(key)),
        );
      }
      // A room with no sessions has no workspace at all: a DELETE-based frame (the light reset) carries
      // no `workspace` to replace them with, so the per-group and per-session entries a client already
      // holds would keep describing the room that just went away.
      if (active.sessions.length === 0) workspaces = {};
    }

    ctx.patch({
      ...(combinations === null ? {} : { combinations }),
      ...(workspaces === undefined ? {} : { workspaces }),
      ...(dialog === null ? {} : { dialog }),
      ...(roomGroup === "" ? {} : { group: roomGroup }),
      // A frame carrying the list — the join frame, or the `session` action's broadcast — is the room
      // saying what it holds. An empty list is an answer, not silence: this is what lets a view tell
      // "the room has no session for this group" from "the room has not said yet" (see NdmspcWsState).
      ...(active.sessions === undefined ? {} : { sessionsKnown: true }),
      ...active,
    });
  },
};

/**
 * The built-in handlers, tried in order after any caller-supplied ones.
 *
 * Returned fresh on each call so a client can keep its own copy without one
 * instance's state leaking into another's.
 */
export function defaultHandlers(): NdmspcMessageHandler[] {
  return [welcomeHandler, heartbeatHandler, clientsHandler, ngntHandler];
}
