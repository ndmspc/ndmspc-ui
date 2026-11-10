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
  /**
   * Whether a stored file in it could be named by its room URL, so a reader can offer the choice of
   * writing the URL or the plain name (`fileUrl` picks it). False when the room has none to give.
   */
  fileUrls: boolean;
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
  const envelope = reply as
    | { payload?: { name?: unknown; macro?: unknown; fileUrls?: unknown } }
    | null
    | undefined;
  const text = envelope?.payload?.macro;
  if (typeof text === "string") {
    const name = envelope?.payload?.name;
    return {
      name: typeof name === "string" && name !== "" ? name : FALLBACK_NAME,
      text,
      reason: "",
      // The room's own answer: only an explicit `true` means a URL exists.
      fileUrls: envelope?.payload?.fileUrls === true,
    };
  }
  const refusal = failureOf(reply);
  return { name: "", text: "", reason: refusal === "" ? NO_MACRO : refusal, fileUrls: false };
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

/** The include a guard needs: the logger the rest of ndmspc reports through. */
const LOGGER_INCLUDE = "#include <ndmspc/core/NLogger.h>";

/** How much of the declaring expression the guard's message repeats. */
const EXPRESSION_IN_MESSAGE = 80;

/** A pointer a step declared: `auto * name = <expr>;`. */
const POINTER_DECLARATION = /^(\s*)auto\s*\*\s*([A-Za-z_]\w*)\s*=\s*(.+);\s*$/;

/** One line of a guard, indented one step further than the declaration it follows. */
function guardFor(indent: string, pointer: string, expression: string): string[] {
  const shown =
    expression.length > EXPRESSION_IN_MESSAGE
      ? `${expression.slice(0, EXPRESSION_IN_MESSAGE)}…`
      : expression;
  // The expression itself is not repeated inside the format string: a C string in it would need its
  // quotes escaped, and the pointer plus the call is what a reader needs to find the failing step.
  return [
    `${indent}if (${pointer} == nullptr) {`,
    `${indent}  NLogError("${pointer} is nullptr: ${shown.replace(/[\\"]/g, (c) => `\\${c}`)}");`,
    `${indent}  return;`,
    `${indent}}`,
  ];
}

/**
 * The macro with a null check after every pointer it declares — the **full** view of it.
 *
 * A step that produced nothing (a file that would not open, an object that is not there) leaves its
 * pointer null, and the lines after it find out by crashing somewhere else entirely. This turns that
 * into a message naming the step and an early return, so a macro run by hand says what it could not
 * do instead of dying inside the next call.
 *
 * Only `auto *` declarations are guarded: they are the shape every tool writes (see
 * `NMcpToolInfo::macroLines`), and anything else would be a guess. Nothing else in the text is
 * touched, and guarding an already-guarded macro changes nothing.
 *
 * @param text A combination's macro, as the room wrote it.
 * @returns The same macro with one guard per declared pointer (and the logger's include, when the
 *          guards need it), or `text` unchanged when it declares no pointer.
 */
export function withGuards(text: string): string {
  if (text.trim() === "") return text;

  const lines = text.split("\n");
  const out: string[] = [];
  for (let index = 0; index < lines.length; ++index) {
    const line = lines[index];
    out.push(line);
    const declaration = POINTER_DECLARATION.exec(line);
    if (declaration === null) continue;
    // Already guarded: the next line checks this very pointer (a macro guarded before, or the room's
    // own text). Guarding it twice would nest two identical checks.
    const next = lines[index + 1] ?? "";
    if (next.trimStart().startsWith(`if (${declaration[2]} == nullptr)`)) continue;
    out.push(...guardFor(declaration[1], declaration[2], declaration[3].trim()));
  }
  if (out.length === lines.length) return text; // nothing was declared: the macro is its own macro

  // The guards call NLogError, so the include has to be there — after the existing ones when the
  // macro has them, at the top when it does not, and only once either way.
  if (!out.some((line) => line.trim() === LOGGER_INCLUDE)) {
    const lastInclude = out.reduce(
      (last, line, index) => (line.trimStart().startsWith("#include") ? index : last),
      -1,
    );
    out.splice(lastInclude + 1, 0, LOGGER_INCLUDE);
    if (lastInclude < 0) out.splice(1, 0, ""); // keep it off the first line's shoulder
  }
  return out.join("\n");
}
