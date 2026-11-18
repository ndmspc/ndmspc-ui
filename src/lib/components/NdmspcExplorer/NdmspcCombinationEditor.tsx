/**
 * NDMSPC UI — `NdmspcCombinationEditor`.
 *
 * The Explorer's working pane: the combination as a **stack of elements**, one per level — the file,
 * the reshapes under it, the maps under those. Each element carries its own arguments and, beside them,
 * the configurations that already exist at that level, so a step that has been used before is picked
 * rather than typed again.
 *
 * The working state (the picked branch, the steps saved but not created, the tour's focus, whether the
 * next form is revealed) lives in the shared **combination state** (`explorer/state.ts`), keyed by this
 * pane's scope — the group and the session. So the pane, the Combinations dialog and the tour all read
 * one source, and switching session/group cannot leave one pane's work on another. The Explorer mounts
 * this with a `key` of its scope, so local state (typing, disclosure) is discarded on a scope change.
 *
 * The rules for what a level offers live in `explorer/stack.ts`, away from this file, because they are
 * the part worth testing.
 *
 * Each step carries a **box**: the pane has one Save & Run below the last step, and it runs the steps that
 * are checked, in order — the same suffix rule and the same loop (`explorer/rerun.ts`,
 * `explorer/runSteps.ts`) the Combinations dialog uses. So what to (re)run is picked on the steps
 * themselves, where the work is, and the dialog is only needed to see the whole forest.
 */
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  actionOfTool,
  dispatchFieldAction,
  failureOf,
  focusBranchOf,
  refreshStep,
  toolNameOf,
} from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import { openToolStep } from "../../explorer/openToolStep";
import type { RerunStep } from "../../explorer/rerun";
import {
  liveRootOf,
  preselected,
  rerunStepsOf,
  sameArguments,
  toggleStep,
  withEdited,
} from "../../explorer/rerun";
import { getReviewRun, setReviewRun, subscribeReviewRun } from "../../explorer/review";
import { runSteps } from "../../explorer/runSteps";
import type { StackDraft, StackElement } from "../../explorer/stack";
import { carriedDrafts, stackOf } from "../../explorer/stack";
import type { NdmspcCombinationScope } from "../../explorer/state";
import {
  advance,
  focusApplies,
  getCombinationState,
  newStep,
  pick,
  resolvePath,
  saveDraft,
  sessionWorkOf,
  setFocus,
  subscribeCombinationState,
} from "../../explorer/state";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../../room/types";
import {
  controlToolName,
  defaultArguments,
  liveDefaultsOf,
  messageOf,
  splitToolName,
} from "../../tools";
import { cn } from "../../utils";
import { clearPadsView } from "../../viewport/padsView";
import Disclosure from "../common/Disclosure";
import JsonTree from "../common/JsonTree";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import NdmspcRunDialog from "./NdmspcRunDialog";

/** The sentinel the level's picker uses for "a step that does not exist yet"; it never leaves the
 *  control, so it cannot collide with a node id. */
const NEW_STEP = "new";

export interface NdmspcCombinationEditorProps {
  /** The room's session; actions are invoked over its one websocket. */
  session: NdmspcRoomSession;
  /** Heading above the stack. */
  title?: string;
  /** The tools of the group being shown: what may follow what, and what a step's fields are. */
  tools: NdmspcMcpTool[];
  /** The group being shown — part of this pane's scope. */
  group?: string;
  /** Whether a tool listing is in flight (the room's tools arrive after it connects). */
  toolsLoading: boolean;
  /** The last tool-listing failure; empty when none. */
  toolsError: string;
  /** Why there is no list to fetch at all (e.g. a read-only link); empty when there is. */
  toolsHint: string;
  /** The workspace schema the server republishes — the source of the fields' live defaults. */
  workspace: NdmspcWorkspace | null;
  /** Whether this session may only read: it can create nothing, so no step is offered. */
  readOnly: boolean;
  /** The combination tree's roots — the configurations the room holds. */
  roots: NdmspcCombinationNode[];
  /** The room's live chain (`combinations.active`), to tell a live step from one needing a rerun. */
  active?: string[];
  /** The session the pane is on (its root's id) — part of this pane's scope, and the run dialog's scope. */
  sessionId?: string;
  /** The room's live sessions (their root ids), so the run dialog reads each open session as "on server". */
  sessionIds?: string[];
  /**
   * Whether the run dialog is open. A caller that owns it (the room bar, so a combination can be run from
   * there) passes it; without one the pane keeps its own.
   */
  runOpen?: boolean;
  /** Called when the run dialog asks to close. */
  onRunClose?: () => void;
  /**
   * Called with a session id when the **root** picker picks another session — the root step is the
   * session, so picking one switches the room to it (shared, every client follows).
   */
  onSessionChange?: (id: string) => void;
  className?: string;
}

export default function NdmspcCombinationEditor({
  session,
  title = "Combination",
  tools,
  group,
  toolsLoading,
  toolsError,
  toolsHint,
  workspace,
  readOnly,
  roots,
  active = [],
  sessionId,
  sessionIds,
  runOpen,
  onRunClose,
  onSessionChange,
  className,
}: NdmspcCombinationEditorProps) {
  const blocked = blockReason(readOnly, tools, toolsLoading, toolsError, toolsHint);
  /** This pane's scope: the group and the session. Everything it reads and writes is keyed by it. */
  const scope: NdmspcCombinationScope = { group: group ?? "", session: sessionId ?? "" };
  const store = useSyncExternalStore(
    subscribeCombinationState,
    getCombinationState,
    getCombinationState,
  );
  const work = sessionWorkOf(store, scope);
  // The branch as stored, trimmed to the nodes that exist, then the tour's branch when a step is focused.
  // The tree walked is the whole group's: the root level's picker lists every session, because the root
  // step *is* the session — the first row is which one the room is on.
  const pickPath = resolvePath(scope.session, work.pick, roots, active);
  const focus = focusApplies(store.focus, scope) ? store.focus : null;
  const path = focus === null ? pickPath : focusBranchOf(focus.action, pickPath, roots, tools);
  const elements = stackOf({
    roots,
    path,
    tools,
    workspace,
    readOnly,
    showNext: work.reveal || focus !== null,
    saved: work.drafts,
    ...(focus === null ? {} : { prefer: focus.action }),
    ...(focus === null || focus.params === undefined ? {} : { preferParams: focus.params }),
  });
  /** The nodes a run has produced while this pane was up, so a session it just started counts as run. */
  const [ran, setRan] = useState<Set<string>>(() => new Set());
  // A session that has been started but has not run its first step is working on that first step: its
  // root is in the tree already, yet nothing has happened in it, so the stack must not move on to the
  // next step it *could* do. Its own arguments say so (the room marks a started session as not run) -
  // and a run that has just succeeded says so at once, so the stack moves on the moment the step runs
  // rather than when the tree comes back around.
  const unrun =
    path.length > 0 &&
    !ran.has(path[0] ?? "") &&
    roots.find((one) => one.id === path[0])?.params?.["pending"] === true;
  // Such a session is only its first step: the steps after it are not offered until it has run, since
  // there is nothing yet for them to work on.
  const stack = unrun ? elements.slice(0, 1) : elements;

  // What the room holds on this branch, marked live or stale — the same list the Combinations dialog works
  // from, so the two cannot disagree. The pane's own rows are the authority on *what is shown*, though: a
  // level with nothing created there yet has no node and no saved step, so it is not in this list, and it
  // is still a step the user can run (that run is what creates it).
  const branchRoot = roots.find((one) => one.id === path[0]);
  const described = rerunStepsOf({
    roots,
    path,
    active,
    saved: work.drafts,
    live: branchRoot !== undefined && liveRootOf(branchRoot, active, sessionIds),
  });
  const steps: RerunStep[] = stack.map((element, depth) => {
    const known = described.find((one) => one.depth === depth);
    if (known !== undefined) return known;
    // A level not on the branch yet: it is the step about to be created, so it has nothing live and needs
    // a run. Its arguments are its form's (see `valuesOf`), so none are stored here.
    return {
      depth,
      nodeId: element.nodeId,
      action: element.action,
      short:
        element.tool === undefined
          ? splitToolName(toolNameOf(element.action)).action
          : splitToolName(element.tool.name).action,
      label: "",
      params: {},
      stale: true,
      onServer: false,
      ...(element.draft === true ? { draft: true } : {}),
    };
  });
  /**
   * Whether a level can be run at all: its action has a tool in this group, and that tool is not one that
   * works through its own form (see `runButton`). A level with nothing to invoke is listed without a box.
   */
  const runsAt = (depth: number): boolean => {
    const action = stack.find((one) => one.depth === depth)?.action;
    const tool = tools.find((one) => actionOfTool(one) === action);
    return tool !== undefined && tool.runButton !== false;
  };
  /** The branch as one string: what a per-branch pick (the checks, the edited levels) is held against. */
  const branchKey = path.join("/");
  /**
   * Which steps' forms have been **changed** since the room ran them, by level, held against the branch the
   * change was made on (like the checks, so an edit cannot follow the user onto another branch).
   *
   * A step whose form differs from the arguments the room recorded needs a run as much as a stale one does,
   * and running it means running the steps under it — so an edited step checks the whole path below it. The
   * comparison is against the element's own values, which is where the room's arguments and the user's
   * typing meet (see `NdmspcElement`'s `edited`).
   */
  const [editedBy, setEditedBy] = useState<{ branch: string; depths: Set<number> } | null>(null);
  const editedDepths = editedBy !== null && editedBy.branch === branchKey ? editedBy.depths : null;
  /**
   * Note that a step's form was changed (or put back). The child reports it from an effect, so this runs
   * after the render that saw the change and cannot loop: it only writes when the answer differs.
   */
  const markEdited = (depth: number, edited: boolean) => {
    setEditedBy((current) => {
      const depths =
        current !== null && current.branch === branchKey ? current.depths : new Set<number>();
      if (depths.has(depth) === edited) return current;
      const next = new Set(depths);
      if (edited) next.add(depth);
      else next.delete(depth);
      return { branch: branchKey, depths: next };
    });
  };
  /**
   * Which steps run. A step's checkbox selects it **and everything below it** — a step cannot rerun
   * without the steps under it — so the selection is the suffix rule the dialog uses (`toggleStep`).
   * Held against the branch it was made on, so picking another branch hands the checks back to the
   * branch's own stale ones rather than carrying a selection onto a branch it does not describe.
   */
  const [chosen, setChosen] = useState<{ branch: string; set: Set<number> } | null>(null);
  /** The steps that can be run, and the checked ones among them, shallowest first. */
  const runnable = steps.filter((one) => runsAt(one.depth));
  /** What the user last picked, or nothing when they have not picked anything. */
  const picked = chosen !== null && chosen.branch === branchKey ? chosen.set : new Set<number>();
  /**
   * The checks shown: what the user ticked, **plus** what the branch needs — the steps that are not live
   * and every step whose form was changed (see `withEdited`).
   *
   * They are added together rather than one replacing another, because they answer different halves of the
   * same question: a tick is the user saying "run this", the rest is the branch saying "this does not match
   * what the room holds". Nothing is checked for merely being the last step: a branch with nothing to run
   * opens with nothing checked, so Save & Run stays off until the user asks for something.
   */
  const selected = withEdited(
    picked,
    [...preselected(steps), ...(editedDepths ?? [])],
    stack.length,
  );
  const choose = (set: Set<number>) => setChosen(() => ({ branch: branchKey, set }));
  const togglePick = (depth: number) => choose(toggleStep(selected, depth, stack.length));
  const checked = runnable.filter((one) => selected.has(one.depth));
  /**
   * Whether there is anything to **review**: a branch of one step that has not been created is what starts
   * a combination, so there is nothing to look at before running it — that run is what makes the branch.
   */
  const canReview = steps.length > 1 || steps[0]?.nodeId !== "";

  /** The branch's last step: what the pane opens on, and where it lands after a delete. */
  const lastStep = Math.max(0, stack.length - 1);
  /**
   * The steps opened by hand, when **One step** is off. It starts on the last one, so turning One step off
   * shows the step the work ended on rather than nothing.
   */
  const [open, setOpen] = useState<Set<number>>(() => new Set([lastStep]));
  /**
   * Whether the pane decides which steps are open: with it on, **exactly one** step is open and every
   * other is collapsed — opening one closes the one that was open, so the pane never shows two forms at
   * once. Off, the steps open and close by hand, as many as the user likes.
   */
  const [auto, setAuto] = useState(true);
  /**
   * The step **One step** was pointed at, and the branch it was pointed at it on. Held together so a pick
   * cannot follow the user onto another branch, where that level is a different step (the same guard the
   * checks use).
   *
   * Unset means **the last step**: that is the pane's default, and it is what it returns to when the step it
   * was on goes away (a delete, a re-run that replaces the tail). Pointing at a level that no longer exists
   * would leave the pane with nothing open.
   */
  const [oneChosen, setOneChosen] = useState<{ branch: string; depth: number } | null>(null);
  const oneStep =
    oneChosen !== null &&
    oneChosen.branch === branchKey &&
    stack.some((one) => one.depth === oneChosen.depth)
      ? oneChosen.depth
      : lastStep;
  /** What is shown open: One step's single rule, or what was opened by hand. */
  const shown = auto
    ? new Set([oneStep])
    : // A hand-opened level that no longer exists (a delete took it) falls back to the last step, so the
      // pane never ends up with every step shut after a delete.
      new Set(
        open.size === 0 || [...open].some((depth) => stack.some((one) => one.depth === depth))
          ? open
          : [lastStep],
      );

  /** Point One step at a step of this branch. */
  const showOnly = (depth: number | null) => {
    setOneChosen(depth === null ? null : { branch: branchKey, depth });
  };

  const toggle = (depth: number) => {
    // **One step**: a step opens *instead of* the one that was open. There is always one, so pressing
    // the open one leaves it open rather than emptying the pane.
    if (auto) {
      showOnly(depth);
      return;
    }
    const next = new Set(open);
    if (next.has(depth)) next.delete(depth);
    else next.add(depth);
    setOpen(next);
  };

  /**
   * Turning One step on keeps the step that is open now (the first, if several are) as the single one, so
   * nothing disappears. Turning it off keeps what is on screen as the hand-opened set.
   */
  const changeAuto = (on: boolean) => {
    if (on) {
      const [first] = [...shown];
      showOnly(first ?? null);
    } else {
      setOpen(new Set(shown));
    }
    setAuto(on);
  };

  /**
   * Show every step at once. One step cannot: it holds the pane to a single open form, so this is a
   * decision made by hand and takes it off — the same way opening one by hand does.
   */
  const expandAll = () => {
    setAuto(false);
    setOpen(new Set(elements.map((one) => one.depth)));
  };

  /**
   * Put every step away. Under One step that is a step of its own — the last one — so the pane is not left
   * empty: folding the whole lot still leaves the step being worked on, and its name opens the others.
   */
  const collapseAll = () => {
    if (auto) showOnly(null);
    else setOpen(new Set());
  };

  /**
   * Move the room to another session. The room's own view hands in `onSessionChange` so every view
   * follows one connection; a standalone Explorer (the browser service, say) has no such owner, so the
   * pane asks the room itself — the same call the tree's session rows make.
   */
  const switchSession = (id: string) => {
    const live = session.getState();
    if (id === "" || id === live.activeSession) return;
    if (onSessionChange !== undefined) {
      onSessionChange(id);
      return;
    }
    void session
      .invoke(controlToolName(live.tools, "session"), { method: "PATCH", session: id })
      .catch(() => {});
  };

  /**
   * Looking at a step, or picking one. A branch is rooted at its session, so picking under **another**
   * session's root switches the room to that session — the root step is the session — rather than merely
   * recording the branch; the pick is still stored, so the pane opens on it once the room's broadcast
   * lands. Anything below the root of the session the room is already on is a configuration at that
   * level, which the store holds for this session.
   *
   * Picking the **first step** is choosing a combination to work on, and the step is about to be run: the
   * pads are emptied in the view, since the drawings on them belong to what ran before. The room's record
   * keeps them — the Combinations panel materializes a node and shows it (see `viewport/padsView`).
   */
  const select = (next: string[]) => {
    const root = next[0];
    if (root !== undefined && next.length === 1) clearPadsView(root);
    if (root !== undefined && root !== session.getState().activeSession) {
      if (next.length > 1) pick(scope, next);
      switchSession(root);
      return;
    }
    pick(scope, next);
  };

  /** Asking for a step that does not exist at this level: show its create form there. */
  const newStepAt = (depth: number) => {
    newStep(scope, path, depth);
  };

  /**
   * Holding a step's configuration. Save & Run stores it before running, so a refused run does not lose
   * it: the step stays saved (and shown as such) until it succeeds or the pane moves on.
   */
  const saveStep = (depth: number, action: string, values: Record<string, unknown>) => {
    saveDraft(scope, depth, action, values);
  };

  /**
   * What each step's form holds right now, by depth. The pane derives a form's values from the element,
   * the fields' defaults and what was typed (see `NdmspcElement`), so the values a run should send are the
   * element's to know — the pane asks it here instead of lifting that state up, which would make the pane
   * and the form disagree about what is on screen.
   */
  const valuesOf = useRef(new Map<number, () => Record<string, unknown>>());
  const registerValues = useCallback(
    (depth: number, read: (() => Record<string, unknown>) | null) => {
      if (read === null) valuesOf.current.delete(depth);
      else valuesOf.current.set(depth, read);
    },
    [],
  );

  /**
   * A run landed: the branch grew, so the pane moves on — and a run that replaced a node carries the chain
   * that hung below it along, so the tail is not lost (see `carriedDrafts`).
   *
   * Every successful run ends here, whichever surface started it — the pane's Save & Run and the run
   * dialog's Execute both report through it — so this is where the **checks** are let go: the ticks were
   * the answer to "what needs running", and they have just run. Leaving them would offer to rerun steps
   * that are live; dropping them hands the pane back to its default, the branch's last step.
   */
  const advanced = (next: string[]) => {
    advance(scope, next, carriedDrafts(roots, path, next));
    setChosen(null);
    setEditedBy(null);
    // A **redirect**'s focus is spent on the run that used it, so the pane is the user's again. A tour
    // keeps its own and takes it back as it moves on (see `NdmspcCombinationFocus.once`).
    if (focus?.once === true) setFocus(null);
  };

  /** Whether every step is open at once — what only the hand-opened mode reaches. */
  const allOpen = elements.length > 0 && elements.every((one) => shown.has(one.depth));
  // The run dialog: the room bar owns it (so a combination can be run from there) when it passes `runOpen`,
  // otherwise the pane keeps its own.
  const [ownRunOpen, setOwnRunOpen] = useState(false);
  /**
   * **Review & run**: whether Save & Run holds the checked steps' configurations and opens the run dialog,
   * where the same steps are shown, instead of running them here and there.
   *
   * One value, held by the **setting** (`explorer/review`, also in the Settings dialog): the header's box
   * decides it, so every pane agrees. Reviewing only makes sense once something exists to look at, so the
   * option is off while the branch is a single, not-yet-created step.
   */
  const reviewSetting = useSyncExternalStore(subscribeReviewRun, getReviewRun, getReviewRun);
  /**
   * The steps Save & Run just held, as the dialog should read them. The store's own save and this pane's
   * props are not ordered — the dialog can render before that update lands — so the configuration the
   * button just held is handed to the dialog directly: reviewing what was replaced instead of what was
   * just configured is what makes the button look like it did nothing.
   */
  const [reviewed, setReviewed] = useState<Record<number, StackDraft>>({});
  // Either opener shows the dialog: the caller's (the room bar, so a combination can be run from there) or
  // the pane's own (Save & Run with Review on).
  const showRun = (runOpen ?? false) || ownRunOpen;
  const closeRun = () => {
    setOwnRunOpen(false);
    setReviewed({});
    onRunClose?.();
  };

  /** Whether a run is in flight here, the step it is on, and why the last one stopped. */
  const [busy, setBusy] = useState(false);
  const [runningDepth, setRunningDepth] = useState(-1);
  const [runError, setRunError] = useState("");

  /**
   * Save & Run: hold every checked step's configuration, then run them in order (see `runSteps`).
   *
   * Holding first is what keeps a refused run from losing the work — the steps stay saved and shown as
   * such — and the values are each form's own, read through `registerValues`. With **Review** on the
   * configurations are only held and the dialog opens on them; the user runs them there.
   */
  const runChecked = async () => {
    if (checked.length === 0) return;
    const valuesAt = (step: RerunStep): Record<string, unknown> =>
      valuesOf.current.get(step.depth)?.() ?? step.params;
    const actionAt = (step: RerunStep): string =>
      stack.find((one) => one.depth === step.depth)?.action ?? step.action;
    for (const step of checked) saveStep(step.depth, actionAt(step), valuesAt(step));
    // Review twice nothing there is to review: a run that is only the branch's first step is what creates
    // the combination, so holding it and asking about it would be asking about nothing (see `canReview`).
    if (reviewSetting && canReview) {
      const held: Record<number, StackDraft> = {};
      for (const step of checked)
        held[step.depth] = { action: actionAt(step), values: valuesAt(step) };
      setReviewed(held);
      setOwnRunOpen(true);
      return;
    }
    setBusy(true);
    setRunError("");
    const outcome = await runSteps({
      invoke: (name, args) => session.invoke(name, args),
      steps,
      selected: new Set(checked.map((one) => one.depth)),
      argsOf: valuesAt,
      onStep: setRunningDepth,
    });
    setRunningDepth(-1);
    setBusy(false);
    if (!outcome.ok) {
      setRunError(outcome.failure);
      return;
    }
    // `advanced` lets the checks go — it is the one place every run lands, the dialog's included.
    if (outcome.ranTo.length > 0) {
      setRan((previous) => new Set(previous).add(outcome.ranTo[outcome.ranTo.length - 1] ?? ""));
      advanced(outcome.ranTo);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {title}
        {/* The pane's own controls, together at the right: **One step** (exactly one step open — the last
            by default — where pressing a step opens that one instead) beside the button that opens or
            folds the lot, which leaves One step since showing them all is not a single-step decision —
            and **Review**, which is what the footer's Save & Run does (see `runChecked`). Shown for a
            single step too, so the header does not come and go. */}
        {elements.length > 0 ? (
          <span className="ml-auto flex items-center gap-1.5">
            {elements.length > 0 ? (
              <>
                <label
                  className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
                  title={
                    auto
                      ? "One step open at a time: pressing another step's name opens that one instead, last step by default"
                      : "Steps stay exactly as they are opened here"
                  }
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-primary"
                    checked={auto}
                    onChange={(event) => changeAuto(event.target.checked)}
                  />
                  One step
                </label>
                <label
                  className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
                  title={
                    reviewSetting
                      ? "Save & Run reviews first: it holds the checked steps and opens the combinations dialog"
                      : "Save & Run runs the checked steps at once, without the combinations dialog"
                  }
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-primary"
                    checked={reviewSetting}
                    onChange={(event) => setReviewRun(event.target.checked)}
                  />
                  Review
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-[10px]"
                  // One step never opens them all, so the button offers what it can: with every step open
                  // (only the hand-opened mode gets there) it folds them, otherwise it opens them — leaving
                  // One step, since showing them all is not a single-step decision. A single step has
                  // nothing to fold or unfold.
                  disabled={elements.length <= 1}
                  onClick={allOpen ? collapseAll : expandAll}
                >
                  {allOpen ? (
                    <>
                      <ChevronsDownUp className="h-3 w-3" />
                      Collapse all
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="h-3 w-3" />
                      Expand all
                    </>
                  )}
                </Button>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {elements.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            {blocked.text !== "" ? blocked.text : "Nothing to start here."}
          </p>
        ) : (
          <div className="space-y-1">
            {stack.map((element) => {
              const step = steps.find((one) => one.depth === element.depth);
              return (
                <NdmspcElement
                  // A step that exists is identified by the node it is; its form must not be thrown away when
                  // the room refreshes that node's values, or typing would be lost. A *fresh* level (nothing
                  // created there yet) is identified by what it was **seeded** with instead: re-seeding it — a
                  // tour moving to another step, or the same step opened again — starts a clean form rather
                  // than keeping what was typed into the previous one. Only a seed that differs from the
                  // schema's own defaults counts: the defaults the room republishes are not a new step, and
                  // remounting for them lost what was typed (a tool whose answer fills the rest of the form —
                  // a choice publishing a list — would drop the choice that asked for it).
                  key={`${element.depth}:${element.action}:${element.nodeId}${
                    element.nodeId === "" ? `:${JSON.stringify(seedOf(element))}` : ""
                  }`}
                  session={session}
                  element={element}
                  path={path}
                  firstStep={element.options.length === 0}
                  open={shown.has(element.depth)}
                  onToggle={() => toggle(element.depth)}
                  readOnly={readOnly}
                  onSelect={select}
                  onNewStep={() => newStepAt(element.depth)}
                  onValues={registerValues}
                  onEdited={markEdited}
                  // A step's own box picks what runs (see `selected`); a step with no tool to invoke, or one
                  // whose tool works through its own form, has none — nothing would run.
                  {...(readOnly || !runsAt(element.depth)
                    ? {}
                    : {
                        checked: selected.has(element.depth),
                        onCheck: () => togglePick(element.depth),
                        needsRun: step?.onServer === false,
                        running: busy && runningDepth === element.depth,
                      })}
                  anchor={element.nodeId === "" && element.draft !== true}
                />
              );
            })}
            {/* One **Save & Run** for the branch, below its last step: it holds every checked step's
                configuration and runs them in order — so what to (re)run is picked here, on the steps
                themselves, rather than in the Combinations dialog. With **Review** on it opens that dialog
                instead, on the same steps. */}
            {readOnly ? null : (
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || checked.length === 0}
                  onClick={() => void runChecked()}
                  data-tour="save-run"
                  title={
                    checked.length === 0
                      ? "Check a step to run it"
                      : `Run the ${checked.length} checked ${checked.length === 1 ? "step" : "steps"} in order`
                  }
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {reviewSetting && canReview ? "Review & Run" : "Save & Run"}
                </Button>
                <span className="text-[10px] text-muted-foreground">
                  {checked.length} of {runnable.length} checked
                </span>
                {runError !== "" ? (
                  <p className="text-[10px] text-destructive">{runError}</p>
                ) : null}
              </div>
            )}
            {blocked.text !== "" ? <Notice {...blocked} /> : null}
          </div>
        )}
      </div>

      {/* The combinations as a run: the dialog holds the combinations tree and the runner — which
          combinations are live on the room, which need (re)running, and an Execute that runs the checked
          ones in order. Ported from the legacy "Running Workspace". Opened from the room bar. */}
      {showRun ? (
        <NdmspcRunDialog
          session={session}
          roots={roots}
          active={active}
          {...(group === undefined || group === "" ? {} : { group })}
          {...(sessionId === undefined || sessionId === "" ? {} : { sessionId })}
          {...(sessionIds === undefined || sessionIds.length === 0 ? {} : { sessionIds })}
          {...(path.length === 0 ? {} : { selectedId: path[path.length - 1] })}
          {...(path.length === 0 ? {} : { pickedPath: path })}
          {...(Object.keys(work.drafts).length === 0 && Object.keys(reviewed).length === 0
            ? {}
            : { saved: { ...work.drafts, ...reviewed } })}
          // The pane's own checks, so Review & Run opens on the steps that are ticked here rather than on a
          // selection of the dialog's making.
          checked={checked.map((one) => one.depth)}
          onSelect={select}
          onRan={advanced}
          onClose={closeRun}
        />
      ) : null}
    </div>
  );
}

/** One level of the combination: what it is, what it may be, its arguments, and whether it runs. */
function NdmspcElement({
  session,
  element,
  path,
  firstStep,
  open,
  onToggle,
  readOnly,
  onSelect,
  onNewStep,
  onValues,
  onEdited,
  checked = false,
  onCheck,
  needsRun = false,
  running = false,
  anchor = false,
}: {
  session: NdmspcRoomSession;
  element: StackElement;
  /** The picked path the whole stack is walking, root first. */
  path: string[];
  /** Whether this element's settings are shown; the pane owns that, so it can collapse them all. */
  open: boolean;
  /** Called when this element's own chevron is pressed. */
  onToggle: () => void;
  readOnly: boolean;
  onSelect: (path: string[]) => void;
  /** Called when the picker's "New step" (or "New session", at the first level) is chosen. */
  onNewStep: () => void;
  /**
   * Registers how to read **what this form holds**; called with `null` when the element goes. The pane's
   * Save & Run sends exactly what is on screen, and only the form knows that (see `registerValues`).
   */
  onValues: (depth: number, read: (() => Record<string, unknown>) | null) => void;
  /**
   * Called when this form starts or stops **differing from what the room ran** (see `edited`), so the pane
   * can check the step and the path below it: a changed step has to run again.
   */
  onEdited?: (depth: number, edited: boolean) => void;
  /**
   * Whether this step is among those the pane's Save & Run runs. A step with no box to tick (a tool that
   * works through its own form, or one this group does not declare) keeps these at their defaults.
   */
  checked?: boolean;
  /** Called when this step's box is ticked or unticked. */
  onCheck?: () => void;
  /** Whether the room does not report this step live, so the row says it needs a run. */
  needsRun?: boolean;
  /** Whether the pane's run is on this step now. */
  running?: boolean;
  /** Whether this element describes a step not created yet: the tutorial anchors Save & Run here. */
  anchor?: boolean;
  /** Whether this element's level holds no configuration yet: the *first* step there, which the sample seeds. */
  firstStep: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /**
   * What the user has put in the fields, by name — and nothing else. What the form shows, and what
   * **Save & Run** sends, is *derived* from this over the tool's own defaults and the step's arguments, most
   * specific last. So an answer arriving a moment after a run fills the fields it knows, leaves what the user
   * typed alone, and the button always sends what is on screen.
   *
   * The tool's defaults are the sample it declares (`file` for `open`), and they seed only the **first** step
   * of that action in the room: a second combination starts empty rather than on the file the last one used.
   */
  const [typed, setTyped] = useState<Record<string, unknown>>({});
  /**
   * Whether the form has **asked the room for data** since it opened — a node picked in the dialog, a
   * saved path chosen from the combo, a folder expanded. A click like that re-answers the fields whose
   * default is the room's data (`liveDefault`), so the answer the form held before it is not a choice to
   * keep beside the new one: changing a predicate takes the new node's parameters, it does not add them
   * to the old selection.
   */
  const [reloaded, setReloaded] = useState(false);
  const defaults = defaultArguments(element.schema);
  const live = liveDefaultsOf(element.schema);
  const seed = firstStep ? defaults : {};
  const values = { ...seed, ...element.values, ...typed };
  // Every data-derived field the user has not answered **since** the ask starts over on the tool's own
  // default — which `withLiveDefaults` has already replaced with the room's newest answer. Without this
  // the stale copy an earlier edit wrote into `typed` (a field's change carries the whole form) outlived
  // the answer it came from.
  if (reloaded) {
    for (const [key, value] of Object.entries(live)) {
      if (!(key in typed)) values[key] = value;
    }
  }
  const setValues = (next: Record<string, unknown>) =>
    setTyped((current) => ({ ...current, ...next }));

  // Where this step hangs: everything picked above it (the roots for the first element).
  const parentPath = path.slice(0, element.depth);
  const here = element.nodeId === "" ? undefined : [...parentPath, element.nodeId];
  const picked = element.options.find((one) => one.id === element.nodeId);
  const short =
    element.tool === undefined ? element.action : splitToolName(element.tool.name).action;
  // At the first level the step **is** the session (its root): its list is the room's sessions and its
  // "new" starts another session. Below, the list is the step's own configurations and the "new" is a step.
  const atRoot = element.depth === 0;
  const newLabel = atRoot ? "New session" : "New step";
  const stepLabel = (one: { label: string }) => (atRoot ? one.label : `Step: ${one.label}`);
  // Deleting the first level deletes the **session** (its root is the session), so it says so.
  const deleteTitle = atRoot
    ? "Delete this session and everything in it"
    : "Delete this step and everything under it";
  const deleteLabel = atRoot ? "Delete this session" : "Delete this step";

  // What this form holds, read on demand by the pane's Save & Run: the values above are derived on every
  // render, and the ref carries the latest one to whoever registered (see `onValues`). Written after the
  // render rather than during it — a form's values are read on a click, never in the same pass that made
  // them.
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  });
  useEffect(() => {
    onValues(element.depth, () => latest.current);
    return () => onValues(element.depth, null);
  }, [onValues, element.depth]);

  /**
   * Whether the user has **changed** this step's configuration — by typing into it, not by the form simply
   * holding more than the node does.
   *
   * The comparison is the node's own arguments against those plus what was typed (`typed`), and nothing
   * else: `values` also carries the schema's seed defaults and the room's live defaults, which a step the
   * user never touched has as well. Comparing against `values` made every first step — and every step whose
   * tool republishes a live default — read as edited the moment it rendered, which checked the whole branch
   * for no reason.
   *
   * A change needs a run again (the room would otherwise redraw what it already has), and the pane turns
   * that into checking this step and every step below it.
   */
  const edited = !sameArguments({ ...element.values, ...typed }, element.values);
  // Reported only when the answer **changes**: the pane's handler is rebuilt every render (it closes over
  // the branch), so running this effect on identity alone would report the same answer over and over.
  const toldEdited = useRef<boolean | null>(null);
  useEffect(() => {
    if (toldEdited.current === edited) return;
    toldEdited.current = edited;
    onEdited?.(element.depth, edited);
  }, [onEdited, element.depth, edited]);

  const remove = () => {
    setBusy(true);
    setError("");
    void session
      .invoke(toolNameOf(element.action), { method: "DELETE", path: here })
      .then((payload: unknown) => {
        // Only a delete that happened collapses the stack; a refusal is reported, so it cannot look
        // like a no-op.
        const failure = failureOf(payload);
        if (failure !== "") {
          setError(failure);
          return;
        }
        onSelect(parentPath);
      })
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  };

  return (
    // No card around a step: the faint left rule under it is what carries the structure, as the legacy
    // inspector's accordion did — a stack of steps rather than a row of boxes.
    <div>
      {/* The tour talks about a step before it talks about what is inside it. The step as a whole, its
          identifier and its name are anchored on **the step the tour has in focus** - so the tour can
          frame the step a run produced, not only the session's first. The row (`own-step`) stays on the
          first step of the tree: that is where a user takes over. */}
      {/* The tour frames a opened step as a whole (`step-block`); at the first level, before anything is
          being opened, the row *is* the session, so the session surface's own target sits here. */}
      <div
        {...(anchor
          ? { "data-tour": "step-block" }
          : atRoot
            ? { "data-tour": "room-session" }
            : {})}
      >
        <div className="flex items-center gap-1.5" data-tour="own-step">
          {/* What the pane's one Save & Run runs: the step itself and, by the suffix rule, everything
              below it. Before the name, so the row reads «this one runs» → what it is. */}
          {onCheck === undefined ? null : (
            <input
              type="checkbox"
              className="h-3.5 w-3.5 shrink-0 accent-primary"
              checked={checked}
              onChange={onCheck}
              title={checked ? "This step runs — uncheck to leave it out" : "Run this step"}
              aria-label={`Run ${short}`}
            />
          )}
          {running ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-primary" /> : null}
          {/* The step's own name opens and closes it, as the chevron at the row's end does. */}
          <button
            type="button"
            onClick={onToggle}
            title={open ? "Collapse" : "Expand"}
            aria-expanded={open}
            {...(anchor ? { "data-tour": "step-name" } : {})}
            className="shrink-0 rounded text-[11px] font-bold tracking-tight text-muted-foreground uppercase transition-colors hover:text-foreground"
          >
            {short}
          </button>
          {element.draft === true ? (
            <>
              <span
                className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] tracking-wide text-amber-600 uppercase"
                title="Saved here, not created on the room yet — these values are this browser's, not the room's"
              >
                saved
              </span>
              {/* A saved step opens on the values it was saved with, which can outlive the default the tool
                  declares (they were written from it once). One press puts the level back to a fresh step,
                  which opens on the tool's own defaults again. */}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onNewStep}
                title="Start this step over from the tool's defaults"
                aria-label="Start this step over from the tool's defaults"
              >
                <RotateCcw className="h-3 w-3" />
              </Button>
            </>
          ) : null}
          {/* The configurations that exist at this level *are* this step's name, so the picker sits where
            the name would be: picking one selects that node (re-scoping the element under it), and **New
            step** puts the level back to a step not created yet — there is no separate add button. The
            first level's list is the room's **sessions** (its own root *is* the session), so its "new"
            reads **New session**. */}
          <Select
            items={{
              ...(readOnly ? {} : { [NEW_STEP]: newLabel }),
              ...Object.fromEntries(element.options.map((one) => [one.id, stepLabel(one)])),
            }}
            value={element.nodeId === "" ? NEW_STEP : element.nodeId}
            // A read-only link shows which session or step is being looked at and cannot move to another:
            // picking one is choosing what the *room* is on, which is the room's own to change.
            disabled={readOnly}
            onValueChange={(next: string | null) => {
              if (next === null) return;
              if (next === NEW_STEP) onNewStep();
              else onSelect([...parentPath, next]);
            }}
          >
            <SelectTrigger
              // The step's own identifier, and — at the first level — the session picker the tour points at
              // once a session exists. One target at a time: a fresh root is the identifier, a picked one
              // the session picker.
              {...(anchor
                ? { "data-tour": "step-identifier" }
                : atRoot
                  ? { "data-tour": "session-picker" }
                  : {})}
              className="h-6 min-w-0 flex-1 rounded-sm border-none bg-muted/30 px-2 text-[10px]"
            >
              <SelectValue>
                {element.nodeId === ""
                  ? newLabel
                  : atRoot
                    ? (picked?.label ?? element.nodeId)
                    : `Step: ${picked?.label ?? element.nodeId}`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {readOnly ? null : (
                <SelectItem value={NEW_STEP} label={newLabel} className="text-[10px]">
                  {newLabel}
                </SelectItem>
              )}
              {element.options.map((one) => (
                <SelectItem
                  key={one.id}
                  value={one.id}
                  label={stepLabel(one)}
                  className="text-[10px]"
                >
                  {one.label}
                  <span className="ml-1 font-mono text-muted-foreground">{one.id}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Whether the room reports this step live, when it does not: the one fact that decides whether
              there is anything to run, said as colour rather than as another word on the row. */}
          {needsRun ? (
            <span
              className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] tracking-wide text-amber-600 uppercase"
              title="Not on the server — checking it and pressing Save & Run brings it back"
            >
              needs run
            </span>
          ) : null}
          {readOnly || here === undefined ? null : confirming ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-6 px-2 text-[10px]"
                disabled={busy}
                onClick={remove}
                title={deleteTitle}
              >
                {busy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                Delete
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[10px]"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setConfirming(true)}
              title={deleteTitle}
              aria-label={deleteLabel}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          {/* The chevron ends the row, as the legacy inspector's trigger did: left to right, the row reads
            what the step is, what may be done to it, and whether it is open. */}
          <button
            type="button"
            onClick={onToggle}
            title={open ? "Collapse" : "Expand"}
            aria-expanded={open}
            className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </div>

        {/* The settings sit behind a faint left rule, indented — the legacy inspector's
          `pl-3 border-l ml-1 border-primary/10`, which is what makes a stack read as nested steps. */}
        {open ? (
          <div
            className="ml-1 space-y-3 border-l border-primary/10 pb-3 pl-3"
            {...(anchor ? { "data-tour": "step-form" } : {})}
          >
            {element.schema === undefined ? null : (
              <SchemaFields
                schema={element.schema}
                values={values}
                onChange={setValues}
                // A read-only link shows the room's values and lets nothing be typed into them: the room
                // would refuse the run anyway, and a form that accepts typing it cannot send is a lie.
                disabled={busy || readOnly}
                onAction={(action, reloads) => {
                  // A click that **asks the room for data** — a node picked, a saved path chosen — makes
                  // every answer the form derived from the previous one stale, so those fields start over
                  // on the answer that is coming (see `reloaded`). Expanding a folder in a picker asks
                  // nothing, so it leaves the form alone.
                  if (reloads === true) {
                    setReloaded(true);
                    setTyped((current) =>
                      withoutKeys(current, Object.keys(liveDefaultsOf(element.schema))),
                    );
                  }
                  // Say why when the room refuses a click - a folder that will not expand, an object that
                  // will not draw - on the step's own error line. Without it a refused click looks like a
                  // dead control, and the reason is only in the message log.
                  void dispatchFieldAction(session, action, parentPath)
                    .then((payload: unknown) => setError(failureOf(payload)))
                    .catch((reason: unknown) => setError(messageOf(reason)));
                }}
                // A field the server marks `refresh` re-derives what the step draws when it changes (a
                // mapping's content, its range, its errors): PATCH the step with the form as it now stands,
                // so the drawing is replaced where it is instead of waiting for Save & Run. A step that does
                // not exist yet has nothing to re-draw, so the choice simply waits for its first run.
                onRefresh={(next) => {
                  if (element.tool === undefined || here === undefined) return;
                  void refreshStep(session, element.tool.name, next, here)
                    .then((payload: unknown) => setError(failureOf(payload)))
                    .catch((reason: unknown) => setError(messageOf(reason)));
                }}
                // A badge is not a click in this combination: it opens that step in the tool it belongs
                // to (the pane switches there), so nothing is dispatched from here.
                onBadge={(badge) => void openToolStep(session, badge.action)}
              />
            )}
          </div>
        ) : null}
      </div>

      {/* What the step recorded, under the same rule but outside the step the tour frames (`step-block`
          above). The run itself is the pane's, below the last step — one Save & Run for the steps that are
          checked, rather than one per step. */}
      {open ? (
        <div className="ml-1 space-y-3 border-l border-primary/10 pb-2 pl-3">
          {/* What the step recorded for itself — the layer a drill landed on, the object a browser step
              picked — read before deciding whether to run the step, and kept behind its own heading so it
              costs one line when it is not being read. */}
          {element.state === undefined ? null : (
            <Disclosure title="State">
              <JsonTree value={element.state} />
            </Disclosure>
          )}

          {/* A refusal from the form's own controls (a click the room would not do): the run's own reason
              is the pane's to show, since the run is its. */}
          {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The same record without `keys`, for dropping the answers a new one makes stale.
 */
function withoutKeys(record: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const next = { ...record };
  for (const key of keys) delete next[key];
  return next;
}

/**
 * What a fresh level was **seeded** with: the values that are not simply the schema's own defaults.
 *
 * A form's identity must not change when the room republishes the defaults it starts from — that is the
 * same step, still being filled in — but it must when a caller seeds it with something of its own (a
 * tour's `preferParams`), so that opens a clean form.
 */
function seedOf(element: StackElement): Record<string, unknown> {
  const defaults = defaultArguments(element.schema);
  const seed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(element.values)) {
    if (JSON.stringify(value) !== JSON.stringify(defaults[key])) seed[key] = value;
  }
  return seed;
}

/** One line saying why the pane has nothing to offer. */
function Notice({ text, error }: { text: string; error: boolean }) {
  return (
    <p className={error ? "text-[11px] text-destructive" : "text-[11px] text-muted-foreground"}>
      {text}
    </p>
  );
}

/**
 * Why the pane cannot offer a step, or an empty reason when it can.
 *
 * The tools are what say which actions exist, and they are fetched after the connection opens (and are
 * not fetched at all over a link that may not write), so "no steps" has several causes that must not
 * look the same.
 */
function blockReason(
  readOnly: boolean,
  tools: NdmspcMcpTool[],
  toolsLoading: boolean,
  toolsError: string,
  toolsHint: string,
): { text: string; error: boolean } {
  // What the room holds comes first: a read-only link shows the same steps and forms, disabled, and the
  // reason below is about not *creating* one. Answering for read-only before looking at the tools hid the
  // whole inspector behind one line, which is not what "you may not change it" means.
  if (tools.length > 0) return { text: "", error: false };
  if (readOnly) {
    return { text: "Read-only session: this link cannot create combinations.", error: false };
  }
  if (toolsLoading) return { text: "Loading the room's tools…", error: false };
  if (toolsError !== "") return { text: toolsError, error: true };
  if (toolsHint !== "") return { text: toolsHint, error: false };
  return { text: "No tools reported by the room.", error: false };
}
