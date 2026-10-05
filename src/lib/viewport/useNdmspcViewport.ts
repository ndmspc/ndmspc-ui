/**
 * NDMSPC UI — `useNdmspcViewport`.
 *
 * Wire a viewport to a room session. The hook builds a `NdmspcPadSource`, subscribes it to the
 * session's `ngnt` frames as an **observing** handler (so it watches them without hiding the
 * handler that reads the same frames for the combination tree), and returns the layout to draw.
 *
 * Pads are kept **per tool group**: a draw is remembered under the group that made it, and only the
 * group being shown is drawn. Switching groups clears the view and restores the target group's own
 * objects, so one tool's drawings never mix into another's — and a client that joins later gets every
 * group's pads from the server and shows the one it is looking at.
 *
 * Without a session it is a plain display: the source still holds the pads, and a caller directs
 * them itself (`show`, `setLayout`, `clear`).
 *
 * An object's action is carried out over the same session by default: the action's path and method
 * become a request (`PATCH ngnt/map`, say), with the renderer's `args` beside the action's own
 * payload. A tool that expects a different shape passes its own `dispatch`.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { toolNameOf } from "../explorer/actions";
import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import { NdmspcPadSource } from "./NdmspcPadSource";
import type { NdmspcPadSourceOptions } from "./NdmspcPadSource";
import { groupPads, mergeGroupPads } from "./padGroups";
import type { NdmspcActionReporter, NdmspcPadLayout } from "./types";

/** What a wired viewport is handed. */
export interface NdmspcViewportApi {
  /** The pads to draw. */
  layout: NdmspcPadLayout;
  /** The pad and tab the last object went to. */
  active?: { padId: string; tabId: string };
  /** Why an action could not be carried out; empty when none. */
  error: string;
  /** Hand to the viewport: what an object produced, and where it happened. */
  onAction: NdmspcActionReporter;
  /** The source, for a caller that wants to direct objects itself (`show`, `clear`, `setLayout`). */
  source: NdmspcPadSource;
}

/** Options for {@link useNdmspcViewport}: the source's, plus whether to follow the session. */
export interface UseNdmspcViewportOptions extends NdmspcPadSourceOptions {
  /** Whether to follow the session's frames. Defaults to `true`. */
  follow?: boolean;
  /**
   * The tool group whose pads are shown. Each group keeps its own objects, so switching groups clears
   * the view and restores that group's drawings rather than piling them onto the one before.
   */
  group?: string;
  /**
   * The session (open file) whose pads are shown. A room can hold several sessions of one group, and
   * each keeps its own objects, so switching sessions clears the view and restores that session's
   * drawings. Falls back to the group when the caller names none.
   */
  sessionId?: string;
}

export function useNdmspcViewport(
  session: NdmspcRoomSession | undefined,
  options: UseNdmspcViewportOptions = {},
): NdmspcViewportApi {
  const { follow = true, layout, dispatch, defaultPad, defaultTab, group, sessionId } = options;

  // Built once per session: the source owns the pads it has been shown. A caller that keeps
  // rebuilding `layout`/`dispatch` on every render would rebuild it — direct the source instead. It is
  // deliberately not rebuilt when the group changes: the same source is cleared and fed the target
  // group's pads (see below), so a switch replaces what it shows rather than mounting a second one.
  const source = useMemo(
    () =>
      new NdmspcPadSource({
        layout,
        dispatch: dispatch ?? (session === undefined ? undefined : sessionDispatcher(session)),
        defaultPad,
        defaultTab,
      }),
    [session, layout, dispatch, defaultPad, defaultTab],
  );

  // The browser group draws one object at a time (a click means "show me this"), so a new pad there
  // replaces the previous tab by default; every other group keeps a tab per drawing. Pads already
  // created keep their own setting — this is only what a **new** pad starts from.
  useEffect(() => {
    source.setDefaultAddTabs(group !== "browser");
  }, [source, group]);

  // Each session's pads, as the server keeps them: a draw replaces the entry of the same (pad, label)
  // rather than stacking, so a session's list is what it is showing. A session that is not on screen
  // has its draws remembered here, ready for when it is shown again. A request that named no session
  // is filed under its group, so a key is a session id or a group name.
  const padsBySession = useRef<Record<string, unknown[]>>({});

  useEffect(() => {
    if (!follow || session === undefined) return;

    // The session on screen, falling back to its group for a caller that names none.
    const shown = sessionId || group || "";
    // Show one session from scratch — this is what makes a switch a switch rather than an append, and
    // what replays what a joining client was handed. The pads themselves are emptied, cells included:
    // `clear()` keeps a pad in its cell, so clearing alone would leave the previous session's cells and
    // add this session's on top (a browser with one pad would show the four ngnt left behind).
    const show = (name: string) => {
      source.setLayout({ ...source.getState().layout, pads: [] });
      const kept = groupPads(padsBySession.current, name);
      if (kept.length > 0) source.handle({ pad: kept });
    };
    show(shown);

    return session.addHandler({
      name: "viewport",
      observe: true,
      // A live draw arrives as `message`; the pads a client is handed when it joins arrive on the
      // `ngnt` frame the server sends it (see NHttpServer::SessionState).
      match: (frame) => frame.event === "message" || frame.event === "ngnt",
      handle: (frame) => {
        const payload = frame.payload;
        if (!isRecord(payload)) return;

        // A client that has just joined is sent every session's pads at once; keep them all and show
        // the session this view is on.
        const all = payload["pads"];
        if (isRecord(all)) {
          for (const [name, list] of Object.entries(all)) {
            if (Array.isArray(list)) padsBySession.current[name] = list;
          }
          show(shown);
        }

        const delta = payload["pad"];
        if (delta === undefined) return;

        // Which session drew it: the frame's own session, else its group, else — an older server that
        // tags neither — the session being shown, which is how this behaved before sessions.
        const drewIn =
          stringOf(payload["session"]) ||
          stringOf(payload["group"]) ||
          workspaceGroupOf(payload) ||
          shown;
        mergeGroupPads(padsBySession.current, drewIn, delta);
        // Only what the shown session draws lands in the view; another session's drawing is remembered
        // for when it is shown, not drawn over this one.
        if (drewIn === shown) source.handle(payload);
      },
    });
  }, [session, source, follow, group, sessionId]);

  const snapshot = useSyncExternalStore(source.subscribe, source.getState, source.getState);
  return {
    layout: snapshot.layout,
    ...(snapshot.active === undefined ? {} : { active: snapshot.active }),
    error: snapshot.error,
    onAction: source.dispatch,
    source,
  };
}

/**
 * An action carried out over a session: its path and method, with the click's `args` beside it.
 * Exported because a caller that composes its own dispatch (to log first, say) still wants this.
 */
export function sessionDispatcher(session: NdmspcRoomSession): NdmspcActionReporter {
  return (action, args) => {
    const payload: Record<string, unknown> = { ...(action.payload ?? {}) };
    if (args !== undefined) {
      // Where the click landed goes beside the action's own payload, exactly as the renderer
      // reported it: which fields it means, and how to read them, is the tool's business — the UI
      // only passes them on. The clicked object itself is left out (large, and only the renderer
      // wanted it).
      const lean = { ...args };
      delete lean["obj"];
      payload["args"] = lean;
    }
    // `invoke` names the action by its tool name (`ngnt/map` -> `ngnt_map`); the verb rides beside
    // the payload. A refusal comes back as the reply's own `result: "failure"`; a transport failure
    // is left to the session's own state (the message log shows it).
    void session
      .invoke(toolNameOf(action.path), { method: action.method, ...payload })
      .catch(() => {});
  };
}

/** The group a frame's workspace schema names, or "" when it names none. */
function workspaceGroupOf(payload: Record<string, unknown>): string {
  const workspace = payload["workspace"];
  if (!isRecord(workspace)) return "";
  const schema = workspace["schema"];
  return isRecord(schema) ? stringOf(schema["group"]) : "";
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
