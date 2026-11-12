/**
 * NDMSPC UI — opening a tool's step, instead of carrying an action out.
 *
 * A node's **badge** names a second thing to do with it — open this object in another tool, say — and
 * what it carries is that tool's own action: its key, and the arguments it would take. A badge does not
 * *run* it: the room switches to the action's group and the pane is lent a fresh form for it, seeded
 * with the action's own payload, and the user presses Save & Run there. A root action starts a session
 * of its own, which is how a redirect into another tool begins.
 */
import type { NdmspcRoomSession } from "../room/NdmspcRoomSession";
import { controlToolName } from "../tools/control";
import { clearPadsView } from "../viewport/padsView";
import type { NdmspcRenderAction } from "../viewport/types";
import { actionOfTool, rootTools } from "./actions";
import { groupOfAction } from "./group";
import { setFocus } from "./state";

/** Ask the pane to open `action` in its own tool, and switch the room to that tool's group. */
export async function openToolStep(
  session: NdmspcRoomSession,
  action: NdmspcRenderAction,
): Promise<void> {
  const group = groupOfAction(action.path);
  // A step that **starts a combination** (its action has no prerequisite — a run offering "open this file
  // in NGNT explorer") hands the pane a fresh form: the pads are emptied with the click, before that tool's
  // group is even shown, rather than only once the offered step is run. The room's record of the drawings
  // is untouched, so the Combinations panel still shows it (see `viewport/padsView`).
  const startsCombination = rootTools(session.getState().tools ?? []).some(
    (tool) => actionOfTool(tool) === action.path,
  );
  if (startsCombination) clearPadsView("");
  // Lent to the pane before the switch: the focus names the group it applies to, so it opens the form
  // the moment that group is the one shown — and the switch below is what makes it.
  setFocus({
    group,
    session: "",
    action: action.path,
    // Let go once the step has run: the pane is the user's again as soon as the tool has opened.
    once: true,
    ...(action.payload === undefined ? {} : { params: action.payload }),
  });
  if (group === "") return;
  // The switch is a room action over the websocket, and the click often comes right after a long run: a room
  // serves one request at a time, so while it was importing it could not keep the socket, and the client is
  // still picking the connection up again. Waiting for it turns "not connected" into the step the user asked
  // for — the focus above is already lent, so this is the only thing that has to land.
  await waitUntilReady(session);
  // The same call the room's own group picker makes, so the choice is shared rather than local.
  await session
    .invoke(controlToolName(session.getState().tools, "group"), { method: "PATCH", group })
    .catch(() => {});
}

/** How long a step waits for a connection that is on its way back: the room is up, it is reconnecting. */
const READY_TIMEOUT_MS = 30_000;
/** How often that wait looks; short enough that the step opens as soon as the socket is up. */
const READY_POLL_MS = 250;

/**
 * Waits for the session's socket to be ready, and returns at once when it already is — or when the session
 * does not say (a caller may hand a plain object with only `getState`). A session that never comes back is
 * not waited on for ever: the switch then fails the way it would have, and the wait is what is not the
 * user's problem.
 */
async function waitUntilReady(session: NdmspcRoomSession): Promise<void> {
  const phase = (session.getState() as { phase?: string }).phase;
  if (phase === undefined || phase === "ready") return;
  for (let waited = 0; waited < READY_TIMEOUT_MS; waited += READY_POLL_MS) {
    await new Promise((resolve) => window.setTimeout(resolve, READY_POLL_MS));
    if ((session.getState() as { phase?: string }).phase === "ready") return;
  }
}

/** A step a **reply** asked the client to open (`payload.open`), or null when it names none. */
export interface NdmspcOpenRequest {
  /** The action to open, as a handler key (`ndmspc/ngnt/open`). */
  action: string;
  /** The values its fresh form starts on. */
  params?: Record<string, unknown>;
  /**
   * What the step reads as, when the client **offers** it rather than taking it — a finished run's
   * notice says what the button does (`Open in NGNT explorer`). A request without one is taken.
   */
  label?: string;
  /** The file the run wrote, when it wrote one: what such an offer names. */
  file?: string;
  /** What the run itself reads as (`Import finished`); the tool's own words for it. */
  what?: string;
}

/**
 * Read `payload.open` — a step a run asks the client to open, the way `payload.dialog` asks it to open a
 * form. It is what lets a **server-side** run (an import, say) hand the user to another tool: the server
 * cannot open a step, the client can.
 */
export function openRequestOf(payload: unknown): NdmspcOpenRequest | null {
  if (typeof payload !== "object" || payload === null) return null;
  const open = (payload as Record<string, unknown>)["open"];
  if (typeof open !== "object" || open === null) return null;
  const request = open as Record<string, unknown>;
  const action = request["action"];
  if (typeof action !== "string" || action === "") return null;
  const params = request["params"];
  const label = request["label"];
  const file = request["file"];
  const what = request["what"];
  return {
    action,
    ...(typeof params === "object" && params !== null && !Array.isArray(params)
      ? { params: params as Record<string, unknown> }
      : {}),
    ...(typeof label === "string" && label !== "" ? { label } : {}),
    ...(typeof file === "string" && file !== "" ? { file } : {}),
    ...(typeof what === "string" && what !== "" ? { what } : {}),
  };
}

/**
 * What a finished run **offers**, or null when it offers nothing: the step a reply named, and the words
 * to put it to the user — what happened, and the file it happened to. A step the reply did not *label* is
 * not an offer: it is taken, not put to anyone (see `openToolStep`).
 */
export interface NdmspcRunOffer {
  /** What the run reads as: the tool's own words (`Import finished`), else the fallback. */
  what: string;
  /** The file the run wrote, when it named one. */
  file?: string;
  /** The step offered, as the reply named it. */
  open: NdmspcOpenRequest;
}

/** Read the offer a reply makes — its labelled step, with what it did — or null when it makes none. */
export function runOfferOf(payload: unknown, fallbackWhat: string): NdmspcRunOffer | null {
  const open = openRequestOf(payload);
  if (open === null || open.label === undefined) return null;
  return {
    what: open.what ?? fallbackWhat,
    ...(open.file === undefined ? {} : { file: open.file }),
    open,
  };
}

/** The step an offer names, as the action `openToolStep` takes. */
export function offerStepOf(offer: NdmspcRunOffer): NdmspcRenderAction {
  return {
    type: "http",
    method: "POST",
    path: offer.open.action,
    ...(offer.open.params === undefined ? {} : { payload: offer.open.params }),
  };
}
