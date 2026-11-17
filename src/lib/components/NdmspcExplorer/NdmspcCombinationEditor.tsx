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
import { useState, useSyncExternalStore } from "react";

import {
  createdPathOf,
  dispatchFieldAction,
  failureOf,
  focusBranchOf,
  refreshStep,
  toolNameOf,
} from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import { openToolStep } from "../../explorer/openToolStep";
import { getReviewRun, setReviewRun, subscribeReviewRun } from "../../explorer/review";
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
  const pending = stack.findIndex((one) => one.nodeId === "");
  const current = pending === -1 ? stack.length - 1 : pending;
  const [open, setOpen] = useState<Set<number>>(() => new Set([current]));
  /**
   * Whether the pane decides which steps are open: with it on, **only the step being worked on** is
   * open and the rest are collapsed — and since the step being worked on is the one that moves as the
   * work goes down a level, the open step follows on its own.
   */
  const [auto, setAuto] = useState(true);
  /** What is shown open: Auto's rule, or what was opened by hand. */
  const shown = auto ? new Set([current]) : open;

  /** Opening anything by hand is taking the decision back, so Auto goes off with it — unless the result
   *  is exactly what Auto shows (only the step being worked on), in which case it takes over again. */
  const openByHand = (next: Set<number>) => {
    if (sameOpen(next, new Set([current]))) {
      setAuto(true);
      return;
    }
    setAuto(false);
    setOpen(next);
  };

  const toggle = (depth: number) => {
    const next = new Set(shown);
    if (next.has(depth)) next.delete(depth);
    else next.add(depth);
    openByHand(next);
  };

  /** Leaving Auto keeps what is on screen: the step it was showing stays open, the rest collapsed. */
  const changeAuto = (on: boolean) => {
    if (!on) setOpen(new Set(shown));
    setAuto(on);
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
   * Holding a step's configuration. The merged **Save & Run** stores it before running, so a refused run
   * does not lose it: the step stays saved (and shown as such) until it succeeds or the pane moves on.
   */
  const saveStep = (depth: number, action: string, values: Record<string, unknown>) => {
    saveDraft(scope, depth, action, values);
  };

  /**
   * A step that ran: the branch grew, so the pane moves on — and a run that replaced a node carries the
   * chain that hung below it along, so the tail is not lost (see `carriedDrafts`).
   */
  const advanced = (next: string[]) => {
    advance(scope, next, carriedDrafts(roots, path, next));
    // A **redirect**'s focus is spent on the run that used it, so the pane is the user's again. A tour
    // keeps its own and takes it back as it moves on (see `NdmspcCombinationFocus.once`).
    if (focus?.once === true) setFocus(null);
  };

  const anyOpen = elements.some((one) => shown.has(one.depth));
  // The run dialog: the room bar owns it (so a combination can be run from there) when it passes `runOpen`,
  // otherwise the pane keeps its own.
  const [ownRunOpen, setOwnRunOpen] = useState(false);
  /**
   * **Review & run**: whether a step's Save & Run holds its configuration and opens the run dialog,
   * where the steps to (re)run are picked, instead of running it there and then.
   *
   * One value, held by the **setting** (`explorer/review`, also in the Settings dialog): the header's box
   * and a step's own box are the same choice, so they never disagree. The first step of a combination is
   * never reviewed either way (see `startsCombination`) — there is nothing to review until it has run.
   */
  const reviewSetting = useSyncExternalStore(subscribeReviewRun, getReviewRun, getReviewRun);
  /**
   * The step **Review & run** was pressed on, as the dialog should read it. The store's own save and this
   * pane's props are not ordered — the dialog can render before that update lands — so the configuration
   * the button just held is handed to the dialog directly: reviewing what was replaced instead of what
   * was just configured is what makes the button look like it did nothing.
   */
  const [reviewed, setReviewed] = useState<Record<number, StackDraft>>({});
  /**
   * Whether a step's box is ticked: the pane's own answer where the user gave one, else the **global**
   * setting. A step that starts a combination is never reviewed — nothing exists to review there, and
   * running it is what creates the combination.
   */
  const reviewOf = (element: StackElement): boolean =>
    startsCombination(element) ? false : reviewSetting;
  // Either opener shows it: the caller's (the room bar, so a combination can be run from there) or the
  // pane's own (Review & run).
  const showRun = (runOpen ?? false) || ownRunOpen;
  const closeRun = () => {
    setOwnRunOpen(false);
    setReviewed({});
    onRunClose?.();
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {title}
        {/* The pane's own controls, together at the right: **One step** (only the step being worked on stays
            open, and it follows the work down) beside the one button that collapses or opens the lot, which
            takes it off since that is the same decision made by hand — and **Review**, which is what a
            step's Save & Run does (see `reviewOf`). Shown for a single step too, so the header does not
            come and go. */}
        {elements.length > 0 ? (
          <span className="ml-auto flex items-center gap-1.5">
            {elements.length > 0 ? (
              <>
                <label
                  className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
                  title={
                    auto
                      ? "Only the step being worked on is open, and it follows the work down"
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
                      ? "Save & Run reviews first: it holds the step and opens the combinations dialog"
                      : "Save & Run runs the step at once, without the combinations dialog"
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
                  onClick={() =>
                    openByHand(anyOpen ? new Set() : new Set(elements.map((one) => one.depth)))
                  }
                >
                  {anyOpen ? (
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
            {stack.map((element) => (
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
                onAdvanced={advanced}
                {...(readOnly
                  ? {}
                  : {
                      onSave: (values: Record<string, unknown>) =>
                        saveStep(element.depth, element.action, values),
                    })}
                onRan={(nodeId) => setRan((previous) => new Set(previous).add(nodeId))}
                review={reviewOf(element)}
                onReview={(values) => {
                  // The dialog reads this step as it is configured **now**, not as the room last ran it.
                  setReviewed({ [element.depth]: { action: element.action, values } });
                  setOwnRunOpen(true);
                }}
                onReviewChange={setReviewRun}
                anchor={element.nodeId === "" && element.draft !== true}
              />
            ))}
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
          onSelect={select}
          onRan={advanced}
          onClose={closeRun}
        />
      ) : null}
    </div>
  );
}

/** One level of the combination: what it is, what it may be, its arguments, and its Run. */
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
  onSave,
  review = false,
  onReview,
  onReviewChange,
  onAdvanced,
  onRan,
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
  /** Called with the fields' values before a run: hold the configuration so a refusal does not lose it. */
  onSave?: (values: Record<string, unknown>) => void;
  /**
   * Whether **Review & run** is on: Save & Run then holds the configuration and opens the run dialog
   * instead of creating the step, so the steps to (re)run are picked there. Off unless the pane says so.
   */
  review?: boolean;
  /** Called when Save & Run should open the run dialog instead of running the step (see `review`). */
  onReview?: (values: Record<string, unknown>) => void;
  /** Called when the Review & run box is changed: the pane keeps the choice for every step. */
  onReviewChange?: (on: boolean) => void;
  /** Called with the path a successful run produced, so the pane can move on to the next step. */
  onAdvanced: (path: string[]) => void;
  /** Called with the node id a run produced, once it succeeded. */
  onRan: (nodeId: string) => void;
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

  // **Save & Run**: hold the configuration, then create/refresh the step. Identical arguments are the
  // same instance (the server refreshes it), changed ones are a new instance and come back as a sibling —
  // which is why the path the server resolved is handed up rather than assumed. Running is also what fills
  // the server's defaults for the step below, so the pane moves on to it when this succeeds.
  const commit = () => {
    if (element.tool === undefined) return;
    onSave?.(values);
    // **Review & run**: the configuration is held and the run dialog opens, where the steps to (re)run
    // are picked and its Execute runs them. Nothing runs here - reviewing first is the whole point.
    if (review) {
      onReview?.(values);
      return;
    }
    setBusy(true);
    setError("");
    const args = element.depth === 0 ? values : { ...values, path: parentPath };
    void session
      .invoke(element.tool.name, args)
      .then((payload: unknown) => {
        const failure = failureOf(payload);
        if (failure !== "") {
          setError(failure);
          return;
        }
        const created = createdPathOf(payload);
        if (created !== undefined) {
          // Say which node the run produced, so the pane can move on to the next step: for a session's
          // first step that is the session itself, and what follows it exists only once this has run.
          onRan(created[created.length - 1] ?? "");
          onAdvanced(created);
        }
      })
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };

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

      {/* What the step recorded, and what running it does, sit under the same rule but outside the step the
          tour frames (`step-block` above): a click meant for the tour's card must not be able to land on
          Save & Run while a tour is still explaining the step. */}
      {open ? (
        <div className="ml-1 space-y-3 border-l border-primary/10 pb-2 pl-3">
          {/* What the step recorded for itself — the layer a drill landed on, the object a browser step
              picked — above the run control: it is read before deciding to run the step, and it is kept
              behind its own heading so it costs one line when it is not being read. */}
          {element.state === undefined ? null : (
            <Disclosure title="State">
              <JsonTree value={element.state} />
            </Disclosure>
          )}

          {/* A step that works through its own form has nothing to run: its tool says so, and the button
            and its note stay out (a click in the form is what does the work). A read-only link has none
            either: the room would refuse the run, so offering it would only promise what it cannot do. */}
          <div className="flex flex-wrap items-center gap-2">
            {readOnly || element.tool?.runButton === false ? null : (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || element.tool === undefined}
                  onClick={commit}
                  title={
                    review
                      ? `Hold ${element.action} and open the run dialog to choose the steps to run`
                      : `Save and run ${element.action}`
                  }
                  {...(anchor ? { "data-tour": "save-run" } : {})}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {review ? "Review & Run" : "Save & Run"}
                </Button>
                {/* Beside the button because that is exactly what it changes: on, Save & Run becomes
                    Review & Run — it holds this step's configuration and opens the run dialog, where the
                    steps to (re)run are picked, rather than running it there and then. On by default, and
                    off on the first step: that one starts the combination, so there is nothing to review
                    until it has run. */}
                <label
                  className="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
                  title="Review before running: open the run dialog so the steps to (re)run can be picked"
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-primary"
                    checked={review}
                    onChange={(event) => onReviewChange?.(event.target.checked)}
                  />
                  Review
                </label>
              </>
            )}
          </div>

          {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Whether two open-step sets hold the same levels. */
function sameOpen(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const depth of a) if (!b.has(depth)) return false;
  return true;
}

/**
 * Whether this step **starts a combination**: the first level — its root *is* the session, and running it is
 * what makes the combination, so there is nothing yet to review. Review & run starts **off** there; every
 * step inside a combination starts on.
 */
function startsCombination(element: StackElement): boolean {
  return element.depth === 0;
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
