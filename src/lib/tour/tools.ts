/**
 * NDMSPC UI — the per-tool guided tour.
 *
 * A short walkthrough of running one tool, generated from what the room advertises — no tool is named
 * here. It first takes the user to the right place (the tool's group, one of its sessions, the
 * Explorer), then opens the tool's step with the room's own defaults and points at **Save & Run**,
 * which the user presses. Nothing is run for them.
 */
import type { NdmspcCombinationNode, NdmspcCombinations } from "../room";
import type { NdmspcMcpTool, NdmspcTutorial } from "../mcp";
import { needsOf } from "./form";
import { splitToolName } from "../tools";
import type { NdmspcTourPlacement, NdmspcTourStep } from "./types";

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

/** One tour of one tool: the tool that declares it, the tour itself, and its place in that tool's list. */
export interface NdmspcTourRef {
  tool: NdmspcMcpTool;
  tutorial: NdmspcTutorial;
  /** Its place among its own tool's tours — what tells two tours of the same tool apart. */
  index: number;
}

/** The tours a tool declares, in the order it declared them (empty when it declares none). */
export function tourRefsOf(tool: NdmspcMcpTool): NdmspcTourRef[] {
  return (tool.tutorials ?? []).map((tutorial, index) => ({ tool, tutorial, index }));
}

/**
 * The name a tour is remembered by — what a finished mark is kept under, and what the tree keys its rows
 * by. A tool may declare several tours, so the tool alone does not identify one: its place in that tool's
 * list is part of the name.
 */
export function tourIdOf(tool: string, index: number): string {
  return `${tool}#${index}`;
}

/**
 * How a tour is named for a user: the tour's own name (declared by the tool, in its own macro), else
 * the tool's title, else its action said the way a person would say it (`browser_browse` reads
 * "Browse"). The last two are only reached by a room built before tours were named — its tools carry
 * no title and their tours no name — and they exist so such a room still has something to offer the
 * tour by; the real answer is for that room to run the build that declares the name.
 */
export function tourLabelOf(ref: NdmspcTourRef): string {
  const named = ref.tutorial.name;
  if (named !== "") return named;
  const { tool } = ref;
  if (tool.title !== undefined && tool.title !== "") return tool.title;
  const words = splitToolName(tool.name).action.replace(/[_-]+/g, " ").trim();
  if (words === "") return tool.name;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Where a tour sits among its group's tours: the place the tour itself declares (`order`, lowest first),
 * else the end of the list — a tour that names no place keeps the order the tools came in.
 */
export function tourOrderOf(ref: NdmspcTourRef): number {
  const order = ref.tutorial.order;
  return typeof order === "number" && Number.isFinite(order) ? order : Number.POSITIVE_INFINITY;
}

/** One tour in the tours' tree: which tour it is, and how deep it sits. */
export interface NdmspcTourEntry extends NdmspcTourRef {
  /** 0 for a tour that starts a chain, 1 for one that builds on another, and so on. */
  depth: number;
}

/**
 * The tours a group offers, as a tree: a tour nests under the tours of the tool it **depends on** —
 * `browse` dependsOn `open`, so the tours on `browse` sit under the browsing tour on `open`. The tools
 * are already a tree; the tours are read out of it. The walk is depth-first, parents first: a tool's own
 * tours in the order they name (`order`, then the order they were written in) — a tool may declare more
 * than one — then the tours of the tools below it. `tools` should be one group's, so a chain is not cut
 * in half; a cycle is never descended into twice.
 */
export function tourTree(tools: NdmspcMcpTool[]): NdmspcTourEntry[] {
  const listed = tools.filter((tool) => (tool.tutorials?.length ?? 0) > 0);

  // A tool's parent: the first of its prerequisites that itself offers a tour.
  const byAction = new Map(listed.map((tool) => [actionOfTool(tool), tool]));
  const children = new Map<string, NdmspcMcpTool[]>();
  const roots: NdmspcMcpTool[] = [];
  for (const tool of listed) {
    const parent = (tool.dependsOn ?? [])
      .map((one) => byAction.get(one))
      .find((one) => one !== undefined);
    if (parent === undefined) {
      roots.push(tool);
      continue;
    }
    const siblings = children.get(actionOfTool(parent)) ?? [];
    siblings.push(tool);
    children.set(actionOfTool(parent), siblings);
  }

  const out: NdmspcTourEntry[] = [];
  const seen = new Set<string>();
  const walk = (tool: NdmspcMcpTool, depth: number): void => {
    const action = actionOfTool(tool);
    if (seen.has(action)) return; // a cycle: do not descend into it again
    seen.add(action);
    // The tool's own tours, in the order they name.
    const own = tourRefsOf(tool).sort(
      (a, b) => tourOrderOf(a) - tourOrderOf(b) || a.index - b.index,
    );
    for (const ref of own) out.push({ ...ref, depth });
    for (const child of children.get(action) ?? []) walk(child, depth + 1);
  };
  for (const root of roots) walk(root, 0);
  // Anything left is inside a cycle: show it at the top rather than lose it.
  for (const tool of listed) walk(tool, 0);
  return out;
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
    /** Where the card sits relative to it; below the target unless the surface says otherwise. */
    placement?: NdmspcTourPlacement;
    next?: boolean;
    advanceOn?: string;
    needsSession?: boolean;
    /** Whether the step moves on by itself once the *next* step's target appears (a run, a click). */
    waitForNext?: boolean;
    /** Whether it also holds until the room is quiet again, so a run's result is really there. */
    waitForIdle?: boolean;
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
  // The pads are the pane the drawing lands in — a full-height pane on the right, so the card sits
  // beside it (on its left) rather than under it, where there is no room.
  pads: {
    target: "room-pads",
    title: "The pads",
    body: "What the tool drew appears here.",
    placement: "left",
  },
  // A dialog a tool opened (`payload.dialog`) — a form the action asks for directly rather than through a
  // step. The card sits over it while it is open and moves on by itself when it closes, so the step keeps
  // no Next: submitting (or cancelling) the dialog is the way forward.
  dialog: {
    target: "action-dialog",
    title: "The dialog",
    body: "Fill in the form and submit it.",
    next: false,
  },
  // The room's own Storage: a step points at its toolbar button and waits while the user opens it — the
  // dialog's table appearing is what moves the tour on. Inside, the dialog is anchored by part
  // (`field:storage:size`, `field:storage:add`), which the `field:` branch below resolves without an
  // entry each.
  storage: {
    target: "field:storage",
    title: "Storage",
    body: "The room's files — open it.",
    next: false,
    advanceOn: "field:storage:table",
  },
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
  // The whole form of the step in hand: for a tool whose form *says* something above its fields — the
  // reshape's list of axes — a card can frame the settings as a whole before going into the fields.
  stepForm: { target: "step-form", title: "The settings", body: "" },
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
    // And it waits for the run itself: pressing the button is not the step, the room finishing the work is
    // — the room can take minutes, and a tool that draws as it goes sends its first pad long before it is
    // done. The wire says when it is over, so the card after this one talks about a result that is there.
    waitForIdle: true,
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
 * The tour a tool declares: the steps one of its tutorials owns (`_meta["ndmspc.io/tutorials"]`, `index`
 * picking which when the tool offers more than one), each opening that action's step with the declared
 * arguments. A tool that declares no such tour offers none — the UI invents nothing.
 */
export function toolTourSteps(
  tools: NdmspcMcpTool[],
  target: string,
  index = 0,
  hasSession = false,
): NdmspcTourStep[] {
  const tool = tools.find((candidate) => candidate.name === target);
  const tutorial = tool?.tutorials?.[index]?.steps ?? [];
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
        // A named surface, one of the form's own fields by name (`field:file`, `field:axes:bins`), or one
        // of the pads by name (`pad:pad1`) — which is how a tour talks about an argument, or about where a
        // drawing lands, without knowing which widget it is.
        const field = step.show.startsWith("field:") ? step.show.slice("field:".length) : "";
        const pad = step.show.startsWith("pad:") ? step.show.slice("pad:".length) : "";
        const surface =
          SHOW_SURFACE[step.show] ??
          (pad !== ""
            ? // Beside the pad rather than over it, as the pads pane's own card is.
              { target: step.show, title: padTitle(pad), body: "", placement: "left" as const }
            : field !== ""
              ? { target: step.show, title: fieldTitle(field), body: "" }
              : // Anything else is a **`data-tour` anchor** a view sets on the DOM itself — a dialog's tab
                // (`dialog-tab:0`), its preview button (`dialog-preview`), a macro pane's buttons
                // (`macro-copy`): the step names what to point at, and the card reads it out of the anchor,
                // so a tool may invent one without the client knowing it in advance.
                { target: step.show, title: anchorTitle(step.show), body: "" });
        // A card that holds for a run: the step's own flag, or the surface's — every `saveAndRun` card does.
        const idle = step.waitForIdle === true || surface?.waitForIdle === true;
        // What the step requires of the form it points into, when it requires anything: read here, resolved
        // (so the card only ever sees a shape it can check) — see `needsMet`.
        const needs = needsOf((step as { needs?: unknown }).needs);
        return {
          id: `toolTour:${index}:show:${step.show}`,
          title: surface?.title ?? "The room",
          body: step.body ?? surface?.body ?? "",
          ...(needs === undefined ? {} : { needs }),
          ...(surface === undefined ? {} : { target: surface.target }),
          placement: surface?.placement ?? "bottom",
          await: true,
          // A surface may carry no Next (the interaction is the way on), and so may the step itself — a
          // card about a control the user presses, like copying the path Storage closes on.
          ...(surface?.next === false || step.next === false ? { next: false } : {}),
          // What the step moves on at: the surface's own, or the step's — a card the user presses
          // something for says what will appear once they have (the pane their button opens).
          ...(surface?.advanceOn === undefined && step.advanceOn === undefined
            ? {}
            : { advanceOn: step.advanceOn ?? surface?.advanceOn }),
          ...(surface?.needsSession === true ? { needsSession: true } : {}),
          ...(idle ? { waitForIdle: true } : {}),
          // A card that holds for the run does not also move on at the first thing the run draws: the run
          // can send several pads, and the card is about the result, not about the first one.
          ...(surface?.waitForNext === true && !idle ? { waitForNext: true } : {}),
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
          ? step.advanceOn === undefined
            ? `Click "${clickName}" to draw it — it appears in the pads.`
            : `Click "${clickName}" to open it.`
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
        // produces is what the step after it points at — or, when the step asks to hold for it, the end of
        // the run itself.
        ...(click === undefined ? { next: false } : { draw: true, next: false }),
        ...(click === undefined && step.waitForIdle !== true ? { waitForNext: true } : {}),
        ...(step.waitForIdle === true ? { waitForIdle: true } : {}),
        // A step that expects the click to open something (a dialog, say) moves on the moment it appears,
        // rather than waiting for a drawing that a click into a dialog never produces.
        ...(step.advanceOn === undefined ? {} : { advanceOn: step.advanceOn }),
        ...withFocus,
      };
    });
  // A room that already has a session skips the steps that start one, so the tour fits both cases.
  return hasSession ? steps.filter((step) => step.needsSession !== true) : steps;
}

/** A field's name as a card title: `file` → `File`; a table's own column (`axes:bins`) → `Bins`. */
function fieldTitle(field: string): string {
  const last = field.slice(field.lastIndexOf(":") + 1);
  return last === "" ? "" : fieldWords(last);
}

/** A pad's name as a card title: `pad1` → `Pad 1`. */
function padTitle(pad: string): string {
  const parts = /^([a-zA-Z]+)(\d+)$/.exec(pad);
  return parts === null ? fieldWords(pad) : `${fieldWords(parts[1]!)} ${parts[2]!}`;
}

/**
 * A **`data-tour` anchor** as a card title, for the anchors no table entry names: its own words, without
 * the part that says where it lives (`macro-copy` → `Copy`, `dialog-tab:0` → `Tab 0`). A tour that wants
 * something else of it says so in the step's own body, which the card shows instead.
 */
function anchorTitle(anchor: string): string {
  const name = anchor.replace(/^(?:dialog|macro)-/, "");
  const words = name
    .split(/[:-]/)
    .filter((word) => word !== "")
    .map((word) => (/^\d+$/.test(word) ? word : fieldWords(word)));
  return words.length === 0 ? "The dialog" : words.join(" ");
}

/**
 * A schema key as a reader's words: the first letter up, and a camel hump read as a word break — so a card
 * about `mappingPad` is titled the way the form labels it ("Mapping pad"), not "MappingPad".
 */
function fieldWords(key: string): string {
  const humped = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  const words = humped === key ? key : humped.toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** An action's own name (`browser/open` → `open`). */
function shortAction(action: string): string {
  const at = action.indexOf("/");
  return at < 0 ? action : action.slice(at + 1);
}
