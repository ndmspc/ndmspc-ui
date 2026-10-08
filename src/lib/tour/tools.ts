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

/** The group a tool belongs to (`ngnt_open` → `ngnt`). */
export function groupOfTool(tool: string): string {
  return splitToolName(tool).group;
}

/** A tool's action as a handler key (`browser_browse` → `browser/browse`). */
export function actionOfTool(tool: NdmspcMcpTool): string {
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
  }
> = {
  // Choosing a tool is the interaction: the step keeps its Next, but only enables it once the room is
  // on the tool's own group.
  group: {
    target: "room-group",
    title: "The tool",
    body: "Choose the tool to work with.",
  },
  // Pressing + New opens the naming dialog — that is what advances the step. Both session steps are
  // only for a room with no session yet.
  sessionNew: {
    target: "room-session-new",
    title: "A new session",
    body: "Start a new session.",
    next: false,
    advanceOn: "session-dialog",
    needsSession: true,
  },
  // Naming the session closes the dialog, which moves on (the `await` step's own rule).
  sessionName: {
    target: "session-dialog",
    title: "Name it",
    body: "Give the session a name.",
    next: false,
    needsSession: true,
  },
  session: { target: "room-session", title: "The session", body: "Name the session to work in." },
  pads: { target: "room-pads", title: "The pads", body: "What the tool drew appears here." },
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
  const steps: NdmspcTourStep[] = tutorial.map((step, index) => {
    // A step that shows a surface or control rather than opening an action.
    if (step.show !== undefined) {
      const surface = SHOW_SURFACE[step.show];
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
        // The group step is tied to the tool's own group: the user must land on it.
        ...(step.show === "group" ? { pickGroup: groupOfTool(tool.name) } : {}),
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
        focus: { action, ...(step.params === undefined ? {} : { params: step.params }) },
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
      focus: { action, ...(step.params === undefined ? {} : { params: step.params }) },
    };
  });
  // A room that already has a session skips the steps that start one, so the tour fits both cases.
  return hasSession ? steps.filter((step) => step.needsSession !== true) : steps;
}

/** An action's own name (`browser/open` → `open`). */
function shortAction(action: string): string {
  const at = action.indexOf("/");
  return at < 0 ? action : action.slice(at + 1);
}
