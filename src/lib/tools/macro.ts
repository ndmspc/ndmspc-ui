/**
 * NDMSPC UI — the macro a room writes for a combination.
 *
 * A room's `ndmspc/macro` tool answers with the macro's source and the file name it wants, and the whole
 * of a call's reply is the handler's own envelope: a websocket call resolves with what the route
 * answered, so the macro sits under the envelope's `payload` (`{"result":"success","payload":{…}}`).
 * Reading that here — once, with the shape it can and cannot take — is what keeps a view from reporting
 * "no macro" for a room that answered perfectly well.
 */
import type { NdmspcMcpTool } from "../mcp";
import { failureOf } from "../room/reply";

/** What a room's reply says about a combination's macro: its source and name, or why there is none. */
export interface NdmspcMacroReply {
  /** The file name the room asks for (ROOT names a macro after the function in it, so the room picks it). */
  name: string;
  /** The macro's source. */
  text: string;
  /** Why there is no macro, for a reader ("" when there is one). */
  reason: string;
}

/** The fallback name, for a room that writes a macro without naming it. */
const FALLBACK_NAME = "combination.C";

/** What went wrong, when a reply carries no macro: the room's own reason, or the plain fact. */
const NO_MACRO = "The room wrote no macro for this combination.";

/**
 * The macro a room's reply carries, or the reason it carries none.
 *
 * @param reply What {@link NdmspcRoomSession.invoke} resolved with — the handler's whole envelope.
 */
export function macroOf(reply: unknown): NdmspcMacroReply {
  const envelope = reply as { payload?: { name?: unknown; macro?: unknown } } | null | undefined;
  const text = envelope?.payload?.macro;
  if (typeof text === "string") {
    const name = envelope?.payload?.name;
    return {
      name: typeof name === "string" && name !== "" ? name : FALLBACK_NAME,
      text,
      reason: "",
    };
  }
  const refusal = failureOf(reply);
  return { name: "", text: "", reason: refusal === "" ? NO_MACRO : refusal };
}

/**
 * Whether the room's image offers the macro export at all.
 *
 * The tool declares its role (`ndmspc.io/control: "macro"`), so this asks the room what it has rather
 * than assuming: an image older than the feature offers none, and there is nothing to ask it for — a
 * view says so plainly instead of sending a request that can only be refused.
 */
export function hasMacroTool(tools: NdmspcMcpTool[]): boolean {
  return tools.some((tool) => tool.control === "macro");
}
