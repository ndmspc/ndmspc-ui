/**
 * NDMSPC UI — `useNdmspcViewport`.
 *
 * Wire a viewport to a room session. The hook builds a `NdmspcPadSource`, subscribes it to the
 * session's `ngnt` frames as an **observing** handler (so it watches them without hiding the
 * handler that reads the same frames for the combination tree), and returns the layout to draw.
 *
 * Without a session it is a plain display: the source still holds the pads, and a caller directs
 * them itself (`show`, `setLayout`, `clear`).
 *
 * An object's action is carried out over the same session by default: the action's path and method
 * become a request (`PATCH ngnt/map`, say), with the renderer's `args` beside the action's own
 * payload. A tool that expects a different shape passes its own `dispatch`.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { toolNameOf } from "../explorer/actions";
import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import { NdmspcPadSource } from "./NdmspcPadSource";
import type { NdmspcPadSourceOptions } from "./NdmspcPadSource";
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
}

export function useNdmspcViewport(
  session: NdmspcRoomSession | undefined,
  options: UseNdmspcViewportOptions = {},
): NdmspcViewportApi {
  const { follow = true, layout, dispatch, defaultPad, defaultTab } = options;

  // Built once per session: the source owns the pads it has been shown. A caller that keeps
  // rebuilding `layout`/`dispatch` on every render would rebuild it — direct the source instead.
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

  useEffect(() => {
    if (!follow || session === undefined) return;
    return session.addHandler({
      name: "viewport",
      observe: true,
      match: (frame) => frame.event === "message",
      handle: (frame) => source.handle(frame.payload),
    });
  }, [session, source, follow]);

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
