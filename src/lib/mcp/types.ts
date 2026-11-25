/**
 * NDMSPC UI — MCP client types.
 *
 * The subset of the Model Context Protocol the room UI needs: list the tools a
 * room exposes and call one. See `ndmspc/http/mcp/NMcpServer.h`.
 */

/** One tool as returned by `tools/list`. */
export interface NdmspcMcpTool {
  /** Tool name: the handler key with `/` replaced by `_` (`ngnt/open` → `ngnt_open`). */
  name: string;
  /** Description shown to a user/model (possibly the generic fallback). */
  description: string;
  /** JSON Schema of the tool's arguments (the workspace inspector schema). */
  inputSchema: Record<string, unknown>;
  /** Optional MCP title. */
  title?: string;
  /**
   * Actions that must have run before this tool, as the server publishes them under
   * `_meta["ndmspc.io/dependsOn"]` (handler keys, e.g. `ngnt/open`). The server refuses a
   * call whose prerequisite has not run, and lists the tools in this order.
   */
  dependsOn?: string[];
  /**
   * Whether the action starts a combination on its own (`_meta["ndmspc.io/root"]: true`): the group is
   * then a tree even when nothing depends on it, and this action is its first step. Set by a tool whose
   * whole job is one form — without it such a group has no tree and appears only in the Tools panel.
   */
  root?: boolean;
  /**
   * Whether the step is run with a Run button; `false` for a tool that works through its own form
   * instead (`_meta["ndmspc.io/run"]: false`, e.g. `browse`, whose tree draws an object on a click).
   * Absent means run, which is what almost every step is.
   */
  runButton?: boolean;
  /**
   * Whether a person is offered this tool at all; `false` for a tool that is only ever called on the
   * room's behalf — the drawing action a click runs, a helper another action dispatches
   * (`_meta["ndmspc.io/explorer"]: false`). Such a tool still works and is still callable; it is
   * simply left out of the tools a person browses. Absent means offered, which is what most tools are.
   */
  explorer?: boolean;
  /**
   * The guided tours the tool declares (`_meta["ndmspc.io/tutorials"]`, or the single
   * `_meta["ndmspc.io/tutorial"]` a tool with just one publishes): each is what it is called, what it
   * does, and the steps to walk — a tool may offer more than one (a browsing tour, then a projecting
   * one). Absent means the tool offers none.
   */
  tutorials?: NdmspcTutorial[];
  /**
   * The tool's handler key (`_meta["ndmspc.io/action"]`, e.g. `ndmspc/ngnt/open`). The MCP name flattens
   * the key's `/` to `_`, which cannot be undone for a key with a subgroup, so a client that needs the
   * key back — to name a step in the combination tree, to match a `dependsOn` — reads it here.
   */
  action?: string;
  /**
   * The group the tool belongs to (`_meta["ndmspc.io/group"]`): everything before the key's last `/`
   * (`ndmspc/ngnt`). It is what a session and a combination tree are keyed by, and it cannot be recovered
   * from the MCP name when a group's own name contains an `_`.
   */
  group?: string;
  /**
   * What that group is called where a user reads it (`_meta["ndmspc.io/groupLabel"]`, e.g.
   * `"NGNT explorer"`); absent (or empty) says the group's own name reads fine.
   */
  groupLabel?: string;
  /**
   * The role of a platform **control** tool (`_meta["ndmspc.io/control"]`: `session`, `group`, `state`,
   * `heartbeat`, `health`). A client finds "the tool that opens a session" by role rather than by a name
   * it would have to know. Absent for every ordinary tool.
   */
  control?: string;
}

/**
 * A tool's guided tour: its name and what it does, plus the steps. A client offers the tour by its name
 * and description — so a tour of a tool is listed by what it does, not by the tool's own name.
 */
export interface NdmspcTutorial {
  /** What the tour is called (e.g. "Browse a ROOT file"). */
  name: string;
  /** What it does, in the tool's own words. */
  description: string;
  /**
   * Where the tour sits among its group's tours: the list offers them lowest first. Absent means the
   * tour declares no place of its own and keeps the order the tools happen to be listed in.
   */
  order?: number;
  /** The steps to walk, in order. */
  steps: NdmspcTutorialStep[];
}

/** One step of a tool's declared tutorial: an action to open, or a surface to show. */
export interface NdmspcTutorialStep {
  /** The action to open, as a handler key (`browser/open`). Omitted on a step that only shows a surface. */
  action?: string;
  /** The arguments to fill its form with. Omitted: the room's live defaults are used. */
  params?: Record<string, unknown>;
  /**
   * An object to click, by its tree-node id (`hpx`), for a step whose form is a tree: the client points
   * at that node and the user clicks it (a click is what draws it), rather than pressing Save & Run.
   */
  click?: string;
  /**
   * A tree node to expand (a directory or a TTree), by its id: the client points at its expander and
   * moves on once its children appear. Lets a tour open a directory and then draw what is in it.
   */
  expand?: string;
  /**
   * A surface to show instead of an action: `pads`, where what a tool draws appears. Lets a tour end
   * on the result.
   */
  show?: string;
  /**
   * Move the tour on by itself as soon as this `data-tour` element appears — the dialog a click is
   * expected to open, say. Set on a step that carries no Next, so the appearance of what it names is
   * the only way forward.
   */
  advanceOn?: string;
  /**
   * Whether the card offers a **Next** button. True unless the step says otherwise; `false` on a step
   * whose own control is the way forward — copying a path, say, where the press of that control (and what
   * follows it) is the step, so nothing invites walking past the thing the step is about.
   */
  next?: boolean;
  /**
   * Hold the card until the **room is quiet** again — nothing of this client's in flight, and none the
   * room lists either. That is what a run's own card wants: the run it started has finished, and whatever
   * it drew has been drawn, before the tour talks about the result. Carried by the `saveAndRun` surface,
   * so every run card waits for its run; a step may declare it for a card of any other kind.
   */
  waitForIdle?: boolean;
  /**
   * What the step requires of a **form** it points into, when it requires anything — `{field, equals}`:
   * a card that points at a dialog keeps its Next until the form is what the step asked for (see
   * `needsMet`). Read as the step declares it; only a card ever checks it.
   */
  needs?: unknown;
  /** The card's own text for this step, when the tool wants to say more than the default. */
  body?: string;
}

/** Result of `tools/call`: the handler's `payload` envelope (failures throw). */
export interface NdmspcMcpToolResult<T = unknown> {
  payload: T;
}

/** Options for {@link NdmspcMcpClient}. */
export interface NdmspcMcpClientOptions {
  /**
   * Room API base URL (e.g. `http://localhost:8080/api`). A full `.../api/mcp`
   * endpoint is accepted too and used as-is.
   */
  baseUrl: string;
  /** Supplies the `Authorization` header (from the auth service). */
  getAuthHeaders?: () => Record<string, string>;
  /** `fetch` implementation; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Request timeout in milliseconds. Defaults to five minutes — an action can take minutes. */
  timeoutMs?: number;
  /** `fetch` credentials mode. Defaults to `"same-origin"`. */
  credentials?: RequestCredentials;
}
