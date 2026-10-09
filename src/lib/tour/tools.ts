/**
 * NDMSPC UI — the per-tool guided tour.
 *
 * A short walkthrough of running one tool, generated from what the room advertises — no tool is named
 * here. It first takes the user to the right place (the tool's group, one of its sessions, the
 * Explorer), then opens the tool's step with the room's own defaults and points at **Save & Run**,
 * which the user presses. Nothing is run for them.
 */
import type { NdmspcCombinationNode, NdmspcCombinations } from "../room";
import type { NdmspcMcpTool } from "../mcp";
import { splitToolName } from "../tools";
import type { NdmspcTourStep } from "./types";

/** The group a tool belongs to, from its **name** (`ndmspc_ngnt_open` → `ndmspc_ngnt`). */
export function groupOfTool(tool: string): string {
  return splitToolName(tool).group;
}

/**
 * The group a tool belongs to: what the room published (`_meta["ndmspc.io/group"]`, e.g. `ndmspc/ngnt`),
 * else what its name says. The published one is what a session and a combination tree are keyed by, so a
 * caller matching against those — the group picker, the store's session check — must use this one.
 */
export function groupOfToolInfo(tool: NdmspcMcpTool): string {
  const published = tool.group ?? "";
  return published !== "" ? published : groupOfTool(tool.name);
}

/**
 * A tool's action as a handler key: the key the room published (`ndmspc/ngnt/open`), else the name with
 * its separator turned back into a slash (`ndmspc_ngnt_open` → `ndmspc_ngnt/open`).
 */
export function actionOfTool(tool: NdmspcMcpTool): string {
  const published = tool.action ?? "";
  if (published !== "") return published;
  const { group, action } = splitToolName(tool.name);
  return group === "" ? action : `${group}/${action}`;
}

/**
 * How a tour is named for a user: the tour's own name (declared by the tool, in its own macro), else
 * the tool's title, else its action said the way a person would say it (`browser_browse` reads
 * "Browse"). The last two are only reached by a room built before tours were named — its tools carry
 * no title and their tours no name — and they exist so such a room still has something to offer the
 * tour by; the real answer is for that room to run the build that declares the name.
 */
export function tourLabelOf(tool: NdmspcMcpTool): string {
  const named = tool.tutorial?.name ?? "";
  if (named !== "") return named;
  if (tool.title !== undefined && tool.title !== "") return tool.title;
  const words = splitToolName(tool.name).action.replace(/[_-]+/g, " ").trim();
  if (words === "") return tool.name;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The path to the node whose action is `action`, root first, or `[]` when the room holds none. The
 * active combination is preferred, so a step attaches to the session in front of the user.
 */
export function pathOfAction(combinations: NdmspcCombinations | null, action: string): string[] {
  if (combinations === null) return [];
  const onActive: string[] = [];
  let siblings = combinations.roots;
  for (const id of combinations.active) {
    const node = siblings.find((one) => one.id === id);
    if (node === undefined) break;
    onActive.push(id);
    if (node.action === action) return [...onActive];
    siblings = node.children;
  }
  return findAction(combinations.roots, action, []) ?? [];
}

/** The first node in the tree with `action`, as the id path to it. */
function findAction(
  nodes: NdmspcCombinationNode[],
  action: string,
  trail: string[],
): string[] | undefined {
  for (const node of nodes) {
    const path = [...trail, node.id];
    if (node.action === action) return path;
    const deeper = findAction(node.children, action, path);
    if (deeper !== undefined) return deeper;
  }
  return undefined;
}

/** The surfaces/controls a tutorial step may `show`, and how the card behaves for each. */
const SHOW_SURFACE: Record<
  string,
  {
    target: string;
    title: string;
    body: string;
    next?: boolean;
    advanceOn?: string;
    needsSession?: boolean;
    /** Whether the step moves on by itself once the *next* step's target appears (a run, a click). */
    waitForNext?: boolean;
  }
> = {
  // Choosing a tool is the interaction: the step keeps its Next, but only enables it once the room is
  // on the tool's own group.
  group: {
    target: "room-group",
    title: "The tool",
    body: "Choose the tool to work with.",
  },
  // The first step *is* the session, so a session starts by filling it in and running it: the card frames
  // **Save & Run** itself (it sits outside `step-block`, so that is the only cut-out that reaches it) and
  // moves on once the session appears — the root picker. Only for a room that has no session yet.
  sessionNew: {
    target: "save-run",
    title: "A new session",
    body: "Fill in the first step and run it — that starts the session.",
    next: false,
    advanceOn: "session-picker",
    needsSession: true,
  },
  session: { target: "room-session", title: "The session", body: "Pick the session to work in." },
  pads: { target: "room-pads", title: "The pads", body: "What the tool drew appears here." },
  // The open step, told one piece at a time: the step itself, the name it goes by, the argument it takes,
  // and finally the button - which the user presses, so that last card keeps no Next and moves on when
  // the run has produced the next step.
  stepBlock: {
    target: "step-block",
    title: "A step",
    body: "One action of the session, with the settings it runs with.",
  },
  stepName: {
    target: "step-name",
    title: "What it is called",
    body: "A step goes by the action it runs — here, OPEN.",
  },
  // The identifier, before the name: it says which step this is, and its "New step" is how a combination
  // of one's own begins.
  stepIdentifier: {
    target: "step-identifier",
    title: "Which step this is",
    body: "This is the step's own identifier — not a file name, but a name made of the OPEN step's own properties. New step here starts a combination of your own.",
  },
  // The step a run created, framed as a whole before the tour goes into its tree: the step's own frame
  // (`step-block`), which belongs to whichever step the tour has in focus.
  browseStep: {
    target: "step-block",
    title: "The step it made",
    body: "The file is open, and this second step was added for it.",
  },
  saveAndRun: {
    target: "save-run",
    title: "Run it",
    body: "Its arguments are filled in — press Save & Run when you are ready.",
    next: false,
    waitForNext: true,
  },
  // The end of a tour: the room is the user's from here. The step points at the open step's own row;
  // another file is another session, started from the session element above, not from this row.
  ownFile: {
    target: "own-step",
    title: "Your own file",
    body: "Your turn: a file of your own — the next card puts it in the form for you.",
  },
};

/**
 * The tour for one tool: the steps the tool itself declares (`_meta["ndmspc.io/tutorial"]`), each
 * opening that action's step with the declared arguments. A tool that declares no tutorial offers
 * none — the UI invents nothing.
 */
export function toolTourSteps(
  tools: NdmspcMcpTool[],
  target: string,
  hasSession = false,
): NdmspcTourStep[] {
  const tool = tools.find((candidate) => candidate.name === target);
  const tutorial = tool?.tutorial?.steps ?? [];
  if (tool === undefined || tutorial.length === 0) return [];
  // Which step a card is about carries to the cards that follow it: a card describing the step the previous
  // card opened says nothing about the step, and the tour stays on it rather than letting the step go
  // between cards. Only a card about another step - or one that opens a step of its own - names it.
  let carried: NdmspcTourStep["focus"];
  const steps: NdmspcTourStep[] = tutorial
    .map((step, index) => ({ step, index }))
    // A room built before the session became a picker still declares a "name the session" step; the pane
    // has no dialog now, so it is left out — a session is started with **New**, not named. Its index is
    // kept, so the other steps keep the ids they had.
    .filter(({ step }) => step.show !== "sessionName")
    .map(({ step, index }) => {
      const focus =
        step.action === undefined
          ? carried
          : { action: step.action, ...(step.params === undefined ? {} : { params: step.params }) };
      carried = focus;
      const withFocus = focus === undefined ? {} : { focus };
      // A step that shows a surface or control rather than opening an action.
      if (step.show !== undefined) {
        // A named surface, or one of the form's own fields by name (`field:file`) - which is how a tour
        // talks about an argument ("put any file name here") without knowing which widget it is.
        const field = step.show.startsWith("field:") ? step.show.slice("field:".length) : "";
        const surface =
          SHOW_SURFACE[step.show] ??
          (field === "" ? undefined : { target: step.show, title: fieldTitle(field), body: "" });
        return {
          id: `toolTour:${index}:show:${step.show}`,
          title: surface?.title ?? "The room",
          body: step.body ?? surface?.body ?? "",
          ...(surface === undefined ? {} : { target: surface.target }),
          placement: "bottom",
          await: true,
          ...(surface?.next === false ? { next: false } : {}),
          ...(surface?.advanceOn === undefined ? {} : { advanceOn: surface.advanceOn }),
          ...(surface?.needsSession === true ? { needsSession: true } : {}),
          ...(surface?.waitForNext === true ? { waitForNext: true } : {}),
          // The group step is tied to the tool's own group: the user must land on it.
          ...(step.show === "group" ? { pickGroup: groupOfToolInfo(tool) } : {}),
          ...withFocus,
        };
      }

      const action = step.action ?? "";
      const actionTool = tools.find((candidate) => actionOfTool(candidate) === action);
      // An expand step points at the node's expander and moves on when its children appear.
      if (step.expand !== undefined) {
        return {
          id: `toolTour:${index}:expand:${step.expand}`,
          title: actionTool?.title ?? shortAction(action),
          body: step.body ?? `Expand "${step.expand}" to see what is inside it.`,
          target: `tree-expand:${step.expand}`,
          placement: "bottom",
          await: true,
          next: false,
          expandChildrenOf: step.expand,
          ...withFocus,
        };
      }
      // A step the action runs offers Save & Run; one that works through its own form offers the form,
      // and a step that names an object points at that node in the tree (a click is what draws it).
      const runs = actionTool?.runButton !== false;
      const title = actionTool?.title ?? shortAction(action);
      const description = actionTool?.description ?? "";
      const click = step.click;
      // An object's own name, not its path: `ntuple/px` is a branch called "px".
      const clickName = click === undefined ? "" : click.slice(click.lastIndexOf("/") + 1);
      const tail =
        click !== undefined
          ? `Click "${clickName}" to draw it — it appears in the pads.`
          : runs
            ? "Its arguments are filled in — press Save & Run."
            : "Its form is how it works — use it.";
      const target = click !== undefined ? `tree-node:${click}` : runs ? "save-run" : "step-form";
      return {
        id: `toolTour:${index}:${action}`,
        title,
        body: description === "" ? tail : `${description} ${tail}`,
        target,
        placement: "bottom",
        await: true,
        // A step naming an object draws when clicked, so the tour follows on its own — no Next to press.
        // Any other step the user runs follows on its own too: running it is the interaction, and what it
        // produces is what the step after it points at.
        ...(click === undefined ? { next: false, waitForNext: true } : { draw: true, next: false }),
        ...withFocus,
      };
    });
  // A room that already has a session skips the steps that start one, so the tour fits both cases.
  return hasSession ? steps.filter((step) => step.needsSession !== true) : steps;
}

/** A form field's name as a card title: `file` → `File`. */
function fieldTitle(field: string): string {
  return field === "" ? "" : field.charAt(0).toUpperCase() + field.slice(1);
}

/** An action's own name (`browser/open` → `open`). */
function shortAction(action: string): string {
  const at = action.indexOf("/");
  return at < 0 ? action : action.slice(at + 1);
}
