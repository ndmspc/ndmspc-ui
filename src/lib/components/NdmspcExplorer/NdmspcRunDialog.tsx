/**
 * NDMSPC UI — `NdmspcRunDialog`.
 *
 * Two tabs over the room's combinations: **Combination tree** (the whole forest, for picking a branch)
 * and **Run combinations** — a compact view of each combination's steps, with a checkbox per step, so a
 * step, a combination, or several combinations can be brought live. **Execute** runs the checked steps, in
 * order, combination by combination.
 *
 * Opened from the combination pane's own toolbar. Which steps are live follows the room's live chain
 * (`combinations.active`), which is pushed over the websocket, so "on server" always means the room's now
 * without a second read.
 *
 * The combination the pane is on is also shown as **the code it is**: the room writes it out as a ROOT
 * macro (`ndmspc/macro`), which is read whenever the picked branch changes and can be downloaded — what
 * was done in the room, to run locally. That read is the app's one automatic request, and it is tied to
 * the user's own selection rather than to a render (see the no-fetch-on-mount rule); the room writes the
 * macro read-only, so nothing moves when it is asked for.
 */
import { Check, ChevronDown, ChevronRight, Circle, FileCode, Loader2, Play, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { hostActivity } from "../../activity";
import type { RerunCombination, RerunStep } from "../../explorer/rerun";
import { combinationsOf } from "../../explorer/rerun";
import { runSteps } from "../../explorer/runSteps";
import type { StackDraft } from "../../explorer/stack";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode } from "../../room/types";
import { controlToolName, hasMacroTool, macroOf, messageOf, withGuards } from "../../tools";
import { cn } from "../../utils";
import { ActivityProgress, OVERLAY_DELAY_MS, useActivityWaits } from "../NdmspcActivityOverlay";
import NdmspcCombinationTree from "../NdmspcCombinationTree";
import MacroView from "../common/MacroView";
import JsonTree from "../common/JsonTree";
import { downloadText } from "../NdmspcRooms/format";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/resizable";

/** How one combination's execution went, for its header icon. */
type StepStatus = "pending" | "running" | "success" | "error";

/** A step's identity in the checks: its combination and its level. */
function stepKey(rootId: string, depth: number): string {
  return `${rootId}:${depth}`;
}

export interface NdmspcRunDialogProps {
  /** The room's session; the read and every run go over its one websocket. */
  session: NdmspcRoomSession;
  /** The tree's roots — one combination each. */
  roots: NdmspcCombinationNode[];
  /** The room's live chain (`combinations.active`), to tell a live step from a stale one. */
  active: string[];
  /** The tool group the tree should show (the one the Explorer is on). */
  group?: string;
  /** The session the pane is on: the runner lists only that session's combination. */
  sessionId?: string;
  /** The room's live sessions (their root ids), so each open file reads "on server". */
  sessionIds?: string[];
  /** The picked node's id, so the tree marks where the stack is. */
  selectedId?: string;
  /**
   * The picked branch (ids, root first). Its combination is listed as that branch — so picking a different
   * branch shows its own steps and their on-server flags — and it is the one whose steps are checked.
   */
  pickedPath?: string[];
  /**
   * The steps saved in the pane but not created on the room yet, by level — listed after the branch's own
   * steps as drafts that need a run, so the dialog knows what the pane has configured forward.
   */
  saved?: Record<number, StackDraft>;
  /**
   * The levels the pane has **checked**. Opening the dialog from the pane hands over what is ticked there,
   * so reviewing shows the same steps rather than a selection of its own making. Ignored for another
   * combination: a pick inside the dialog is that combination's to check.
   */
  checked?: number[];
  /** Called with the path a run resolved to (or a node picked in the tree), so the pane lands on it. */
  onSelect: (path: string[]) => void;
  /**
   * Called with the deepest path a run resolved to, once it has run: the pane lands there **and moves on
   * to the step after it**, exactly as a plain Save & Run does (see the pane's `advance`). Without it a
   * run made here leaves the pane where it was, on the step that has just been run.
   */
  onRan?: (path: string[]) => void;
  /** Called to close the dialog. */
  onClose: () => void;
  className?: string;
}

export default function NdmspcRunDialog({
  session,
  roots,
  active,
  group,
  sessionId,
  sessionIds,
  selectedId,
  pickedPath,
  saved,
  checked: handedIn,
  onSelect,
  onRan,
  onClose,
  className,
}: NdmspcRunDialogProps) {
  const all = combinationsOf({
    roots,
    active,
    ...(pickedPath === undefined ? {} : { pickedPath }),
    ...(sessionIds === undefined ? {} : { sessions: sessionIds }),
    ...(saved === undefined ? {} : { saved }),
  });
  // This dialog shows the waits itself, so the app-wide overlay stands down while it is open (see
  // `activity/host`): a progress modal on top of the combination would cover the very steps being watched.
  useEffect(() => hostActivity(), []);
  const { shown: waiting, close: closeWaiting } = useActivityWaits(OVERLAY_DELAY_MS);
  // The runner is about the session/branch the pane is on: only that combination is listed, not every
  // session the room holds. It scopes by the picked branch's root (what the inspector is showing) so the
  // two always agree, falling back to the room's active session when nothing is picked.
  const picked = pickedPath?.[0] ?? "";
  const scope = picked !== "" ? picked : (sessionId ?? "");
  const combos = scope === "" ? all : all.filter((one) => one.rootId === scope);
  /** The combination the room is on, as the picker shows it. */
  const currentCombination = scope !== "" ? scope : (sessionId ?? "");
  /**
   * Enter a combination: the room switches to its session — its chain becomes the live one and its pads
   * are re-published, so every websocket client follows — and this dialog closes on it.
   */
  const enterCombination = (rootId: string) => {
    void session
      .invoke(controlToolName(session.getState().tools, "session"), {
        method: "PATCH",
        session: rootId,
      })
      .catch(() => {});
    onClose();
  };

  // Which steps are checked. A pick made here holds for that combination; otherwise the pane's own checks
  // are taken when it opened the dialog, and failing that the steps that need running are checked, so
  // Execute targets what the inspector is on. With nothing picked, every step that needs running is checked.
  const [chosen, setChosen] = useState<{ root: string; set: Set<string> } | null>(null);
  // The checks the pane handed in are its branch's, so they only apply while the dialog is still on the
  // combination it opened for: picking another one here is that combination's own to check.
  const [openedFor] = useState(picked);
  const handed = handedIn === undefined || picked !== openedFor ? null : new Set(handedIn);
  const selected =
    chosen !== null && chosen.root === picked
      ? chosen.set
      : (checksOf(combos, picked, handed) ?? defaultChecks(combos, picked));

  const [status, setStatus] = useState<Record<string, StepStatus>>({});
  const [running, setRunning] = useState<Record<string, number>>({});
  const [response, setResponse] = useState<Record<string, unknown>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [executing, setExecuting] = useState(false);

  // The picked combination, as the macro the room writes for it (`ndmspc/macro`): the code that
  // combination *is*, to read here and to take away with the Download button. The picked branch is the
  // combination it is written for — its own node ids, root first — so the macro is exactly the steps the
  // pane is on rather than whatever the room happens to have live.
  const pickedIds = (pickedPath ?? []).filter((id) => id !== "");
  // The path is an array, so its identity changes with every render: the read follows what it *says*.
  const pickedKey = pickedIds.join("/");
  // The room's own state, not only its combinations: which tools it has arrives with it, and whether it
  // can write a macro at all is one of them (see `hasMacroTool`) — so this pane has to notice when they do.
  const room = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const canWriteMacro = hasMacroTool(room.tools);
  const macroTool = controlToolName(room.tools, "macro");
  /** The last macro the room wrote, and the pick it was written for. */
  const [written, setWritten] = useState<{
    key: string;
    name: string;
    text: string;
    error: string;
    /** Whether a stored file could be named by URL, so the choice of form means something. */
    fileUrls: boolean;
  } | null>(null);
  // Whether the macro names its file by the room's URL (default) or by the plain name. Remote reads the
  // room's storage wherever the macro is run; local reads a copy the user keeps beside it.
  const [fileUrl, setFileUrl] = useState(true);
  // How much of the macro to show: as the room wrote it, or with a null check after every pointer. A
  // view of the same text — nothing is asked of the room for it (see `withGuards`).
  const [view, setView] = useState<"simple" | "full">("simple");
  // Only the macro written for the branch picked *now* is shown: one written for the previous pick must
  // not sit under a new one while the room writes the next.
  const macro = written !== null && written.key === pickedKey ? written : null;
  // What the pane shows: the room's own text, or the same text with a null check after every pointer it
  // declares. Only the reading changes - nothing is re-run, and what Download hands over does not depend
  // on it (it is always the guarded form, see `downloadMacro`).
  const shownCode = view === "full" ? withGuards(macro?.text ?? "") : (macro?.text ?? "");
  // Read when the pick changes — a selection is a lifecycle the user drives, which is the one case the
  // app reads on its own (see the no-fetch-on-mount rule) — and never written back: the export only reads,
  // so asking for a macro costs the room nothing.
  useEffect(() => {
    if (pickedKey === "" || !canWriteMacro) return;
    let live = true;
    void session
      .invoke(macroTool, { method: "GET", combination: pickedKey.split("/"), fileUrl })
      .then((answer) => {
        if (!live) return;
        // The reply is the handler's whole envelope, so the macro is read *out of* it (see `macroOf`): a
        // refusal comes back as a value carrying the room's own reason rather than as a rejection.
        const result = macroOf(answer);
        setWritten({
          key: pickedKey,
          name: result.name,
          text: result.text,
          error: result.reason,
          fileUrls: result.fileUrls,
        });
      })
      .catch((reason: unknown) => {
        if (!live) return;
        setWritten({
          key: pickedKey,
          name: "",
          text: "",
          error: messageOf(reason),
          fileUrls: false,
        });
      });
    return () => {
      live = false;
    };
  }, [session, macroTool, canWriteMacro, pickedKey, fileUrl]);

  /**
   * Hand the written macro to the browser, under the name the room gave it.
   *
   * Always the **guarded** text, whatever the pane is showing: a downloaded macro is run somewhere
   * else, where a step that produced nothing would otherwise stop the run inside the next call with no
   * word about which step it was. The switch decides what is *read* here, not what is taken away.
   */
  const downloadMacro = () => {
    if (macro !== null && macro.error === "")
      downloadText(macro.name, withGuards(macro.text), "text/x-c++src");
  };

  const mark = (rootId: string, value: StepStatus) =>
    setStatus((current) => ({ ...current, [rootId]: value }));

  /** Record a step's answer under the combination it belongs to, for its expanded view. */
  const recordReply = (rootId: string, depth: number, reply: unknown) => {
    const key = stepKey(rootId, depth);
    setResponse((current) => ({ ...current, [key]: reply }));
  };

  const commit = (set: Set<string>) => setChosen(() => ({ root: picked, set }));

  /** Check or uncheck a step, and with it everything below it in that combination — the legacy rule. */
  const toggleStep = (combo: RerunCombination, index: number) => {
    const count = combo.steps.length;
    const start = selected.has(stepKey(combo.rootId, index)) ? index + 1 : index;
    const next = new Set(selected);
    for (let depth = 0; depth < count; depth++) next.delete(stepKey(combo.rootId, depth));
    for (let depth = start; depth < count; depth++) next.add(stepKey(combo.rootId, depth));
    commit(next);
  };

  /** Check or uncheck a whole combination. */
  const toggleCombo = (combo: RerunCombination) => {
    const next = new Set(selected);
    const all = combo.steps.every((one) => next.has(stepKey(combo.rootId, one.depth)));
    for (const one of combo.steps) {
      if (all) next.delete(stepKey(combo.rootId, one.depth));
      else next.add(stepKey(combo.rootId, one.depth));
    }
    commit(next);
  };

  const toggleExpand = (key: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  /**
   * Run the checked steps in order, combination by combination, stopping at the first refusal or failure.
   * The loop itself is `runSteps` — the pane's Save & Run runs over the same one — and what is here is the
   * dialog's own bookkeeping: which combination is running, which step, and what came back.
   */
  const run = async (): Promise<boolean> => {
    setExecuting(true);
    let allOk = true;
    // The deepest node the run created or refreshed, so the pane behind the dialog can move on to the
    // step after it — a run made here is the same run as a plain Save & Run, and must land the same way.
    let ranTo: string[] = [];
    for (const combo of combos) {
      const depths = new Set(
        combo.steps
          .filter((one) => selected.has(stepKey(combo.rootId, one.depth)))
          .map((one) => one.depth),
      );
      if (depths.size === 0) continue;
      mark(combo.rootId, "running");
      const outcome = await runSteps({
        invoke: (name, args) => session.invoke(name, args),
        steps: combo.steps,
        selected: depths,
        onStep: (depth) => setRunning((current) => ({ ...current, [combo.rootId]: depth })),
        onReply: (depth, reply) => recordReply(combo.rootId, depth, reply),
      });
      if (!outcome.ok) {
        mark(combo.rootId, "error");
        allOk = false;
        break;
      }
      if (outcome.ranTo.length > 0) ranTo = outcome.ranTo;
      mark(combo.rootId, "success");
    }
    setExecuting(false);
    // What the run resolved to, so the pane lands on it and moves on to the next step.
    if (allOk && ranTo.length > 0) onRan?.(ranTo);
    return allOk;
  };

  /**
   * The dialog's one action: run what needs running, then enter the combination. With nothing checked
   * there is nothing to run, so it is just the select; a refusal leaves the dialog up with its reason.
   */
  const executeAndSelect = async () => {
    if (selected.size > 0) {
      const ok = await run();
      if (!ok) return;
    }
    enterCombination(currentCombination);
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !executing) onClose();
      }}
    >
      <DialogContent
        className={cn(
          "flex h-[80vh] w-[80vw] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 sm:max-w-none",
          className,
        )}
      >
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle className="text-sm font-bold uppercase">Combinations</DialogTitle>
          <p className="text-[11px] text-muted-foreground">
            The room&apos;s combinations and their steps. Steps that are not live are checked;
            Execute runs the checked ones in order.
          </p>
        </DialogHeader>

        <ResizablePanelGroup className="min-h-0 flex-1">
          {/* The whole forest, for seeing and picking a branch: picking one moves the pane behind the
              dialog, so the stack is on it once the dialog closes. */}
          <ResizablePanel id="tree" defaultSize="35%" minSize="20%" className="min-h-0">
            <NdmspcCombinationTree
              session={session}
              title="Combinations"
              {...(group === undefined || group === "" ? {} : { group })}
              {...(selectedId === undefined || selectedId === "" ? {} : { selectedId })}
              onSelectPath={onSelect}
              className="min-h-0 flex-1"
            />
          </ResizablePanel>
          <ResizableHandle withHandle />

          {/* The runner: each combination as a compact stack of its steps, a checkbox per step. */}
          <ResizablePanel
            id="run"
            defaultSize="65%"
            minSize="30%"
            className="flex min-h-0 flex-col"
          >
            {/* The steps and the code, stacked: the steps take the height they need up to half the pane,
                and the macro fills what is left of it, scrolling inside — so the pane reads as one thing
                from top to bottom rather than leaving a gap under a fixed-height box. Nothing picked means
                no macro to fill it, so the steps keep the whole pane. */}
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
              <div
                className={cn(
                  "min-h-0 overflow-auto",
                  pickedKey === "" ? "flex-1" : "max-h-[50%] shrink-0",
                )}
              >
                {combos.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No combinations to run.</p>
                ) : (
                  <div className="space-y-2">
                    {combos.map((combo) => (
                      <CombinationBlock
                        key={combo.rootId}
                        combo={combo}
                        selected={selected}
                        status={status[combo.rootId] ?? "pending"}
                        running={running[combo.rootId] ?? -1}
                        response={response}
                        expanded={expanded}
                        disabled={executing}
                        onToggleCombo={() => toggleCombo(combo)}
                        onToggleStep={(index) => toggleStep(combo, index)}
                        onToggleExpand={toggleExpand}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* The picked combination as the code it is: the macro the room writes for the branch the
                  pane is on (`ndmspc/macro`), to read here and to take away. Its steps are the ones listed
                  above it, so this sits with them — and it is offered only once a combination is picked,
                  since the macro is written for a particular branch. What is written is read-only: no step
                  is run again and nothing is recorded. */}
              {pickedKey === "" ? null : (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border/40">
                  <MacroView
                    // The pane's own header carries the controls: what this is (the macro and the file it
                    // is written as) on the left, and what one does with it on the right.
                    toolbarLeading={
                      <>
                        <FileCode className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="shrink-0 text-xs font-medium">Macro</span>
                        <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground">
                          {macro?.name ?? ""}
                        </span>
                      </>
                    }
                    code={shownCode}
                    // A room that offers no macro tool is not asked for one: its image is older than the
                    // feature, and saying so is the whole answer (see `hasMacroTool`).
                    note={
                      !canWriteMacro
                        ? "This room's image has no macro export — it predates ndmspc/macro."
                        : macro === null
                          ? "Writing the macro…"
                          : macro.error
                    }
                    onDownload={
                      canWriteMacro && macro !== null && macro.error === ""
                        ? downloadMacro
                        : undefined
                    }
                    downloadLabel="Download"
                    wrap
                    fileUrl={fileUrl}
                    onFileUrlChange={macro?.fileUrls === true ? setFileUrl : undefined}
                    view={view}
                    onViewChange={setView}
                    downloadHint={
                      canWriteMacro
                        ? "Download as a ROOT macro you can run locally - always with the null check after every pointer"
                        : "This room's image predates the macro export"
                    }
                    className="min-h-32 px-3 py-2"
                  />
                </div>
              )}
            </div>

            {/* What the room is running, read *here* rather than as a modal over the dialog: the run this
                panel started is the run it watches, so its progress belongs beside the steps. */}
            {waiting === null ? null : (
              <div className="shrink-0 space-y-3 border-t border-border px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                  <span className="text-xs font-semibold">{waiting.activity.label}…</span>
                  <span className="text-[11px] text-muted-foreground">
                    {waiting.activity.describe !== ""
                      ? waiting.activity.describe
                      : "This can take a moment."}
                  </span>
                </div>
                <ActivityProgress
                  activity={waiting.activity}
                  count={waiting.count}
                  close={closeWaiting}
                />
              </div>
            )}

            <DialogFooter className="mx-0 mb-0 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-end">
              {/* One action: run what needs running, then enter the combination. With nothing to run it is
                  just the select — entering switches the room's session for every client, re-publishes its
                  pads, and closes this dialog. */}
              <Button
                type="button"
                size="sm"
                disabled={executing || currentCombination === ""}
                onClick={() => void executeAndSelect()}
                title={
                  selected.size === 0
                    ? "Enter this combination — every websocket client follows it"
                    : `Run the ${selected.size} checked ${selected.size === 1 ? "step" : "steps"}, then enter this combination`
                }
              >
                {executing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : selected.size === 0 ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {/* One button, two halves that are one action: it runs what is checked and enters the
                    combination. The count lives in the title, not in the label — a dialog opened by
                    Review & run arrives with the stale steps already checked, so "(1)" in the button read
                    like a selection somebody had made rather than the state of the combination. */}
                {selected.size === 0 ? "Select" : "Execute & Select"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={executing}
                onClick={onClose}
              >
                Cancel
              </Button>
            </DialogFooter>
          </ResizablePanel>
        </ResizablePanelGroup>
      </DialogContent>
    </Dialog>
  );
}

/** The checks the caller handed in, as this dialog's keys — or null when it handed none in. */
function checksOf(
  combos: RerunCombination[],
  picked: string,
  handed: ReadonlySet<number> | null,
): Set<string> | null {
  if (handed === null) return null;
  const set = new Set<string>();
  for (const combo of combos) {
    if (picked !== "" && combo.rootId !== picked) continue;
    for (const step of combo.steps) {
      if (handed.has(step.depth)) set.add(stepKey(combo.rootId, step.depth));
    }
  }
  return set;
}

/** The steps of the picked combination that need running — the checks a pick starts from. */
function defaultChecks(combos: RerunCombination[], picked: string): Set<string> {
  const set = new Set<string>();
  for (const combo of combos) {
    if (picked !== "" && combo.rootId !== picked) continue;
    for (const step of combo.steps) {
      if (step.stale) set.add(stepKey(combo.rootId, step.depth));
    }
  }
  return set;
}

/** One combination: a compact stack of its steps, each with a checkbox, and a header that toggles them. */
function CombinationBlock({
  combo,
  selected,
  status,
  running,
  response,
  expanded,
  disabled,
  onToggleCombo,
  onToggleStep,
  onToggleExpand,
}: {
  combo: RerunCombination;
  selected: ReadonlySet<string>;
  status: StepStatus;
  /** The level currently running within this combination, or -1. */
  running: number;
  response: Record<string, unknown>;
  expanded: ReadonlySet<string>;
  disabled: boolean;
  onToggleCombo: () => void;
  onToggleStep: (index: number) => void;
  onToggleExpand: (key: string) => void;
}) {
  const all = combo.steps.every((one) => selected.has(stepKey(combo.rootId, one.depth)));
  return (
    <div className="rounded-md border border-border/40">
      <div className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5">
        <input
          type="checkbox"
          className="h-3.5 w-3.5 shrink-0 accent-primary"
          checked={all}
          disabled={disabled}
          onChange={onToggleCombo}
          aria-label={`Run ${combo.label}`}
        />
        <StatusIcon status={status} />
        <span className="min-w-0 flex-1 truncate text-xs font-medium">{combo.label}</span>
        <span
          className={cn(
            "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] tracking-wide uppercase",
            combo.stale ? "bg-amber-500/10 text-amber-600" : "bg-emerald-500/10 text-emerald-600",
          )}
        >
          {combo.stale ? "needs run" : "on server"}
        </span>
      </div>
      <div className="py-1">
        {combo.steps.map((step, index) => (
          <StepRow
            key={stepKey(combo.rootId, step.depth)}
            step={step}
            index={index}
            checked={selected.has(stepKey(combo.rootId, step.depth))}
            running={running === step.depth}
            response={response[stepKey(combo.rootId, step.depth)]}
            open={expanded.has(stepKey(combo.rootId, step.depth))}
            disabled={disabled}
            onToggle={() => onToggleStep(index)}
            onToggleExpand={() => onToggleExpand(stepKey(combo.rootId, step.depth))}
          />
        ))}
      </div>
    </div>
  );
}

/** One step of a combination: whether it runs, how it went, and what it carries. */
function StepRow({
  step,
  index,
  checked,
  running,
  response,
  open,
  disabled,
  onToggle,
  onToggleExpand,
}: {
  step: RerunStep;
  index: number;
  checked: boolean;
  running: boolean;
  response: unknown;
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onToggleExpand: () => void;
}) {
  return (
    <div className="px-2">
      <div className="flex items-center gap-2 py-1">
        <input
          type="checkbox"
          className="h-3.5 w-3.5 shrink-0 accent-primary"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          aria-label={`Run ${step.action}`}
        />
        {running ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" /> : null}
        <span className="shrink-0 text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
          {index + 1}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs">
          {step.label === "" ? step.short : step.label}
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] tracking-wide uppercase",
            step.onServer ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground",
          )}
          title={step.onServer ? "The room reports this step live" : "Not live on the room"}
        >
          {step.onServer ? "on server" : "not on server"}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{step.action}</span>
        <button
          type="button"
          onClick={onToggleExpand}
          title={open ? "Collapse" : "Expand"}
          aria-expanded={open}
          className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
      </div>
      {open ? (
        <div className="ml-6 space-y-2 border-l border-primary/10 pb-2 pl-3">
          <div>
            <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Arguments</p>
            <JsonTree value={step.params} />
          </div>
          {/* What the step recorded for itself, when it recorded anything: the layer a drill landed on, the
              object a browser step picked. Expanding the step is already the click that asks for it. */}
          {step.state === undefined ? null : (
            <div>
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">State</p>
              <JsonTree value={step.state} />
            </div>
          )}
          {response === undefined ? null : (
            <div>
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Response</p>
              <JsonTree value={response} />
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The combination's status icon: pending, running, done, or failed. */
function StatusIcon({ status }: { status: StepStatus }) {
  if (status === "running") {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />;
  }
  if (status === "success") {
    return <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />;
  }
  if (status === "error") {
    return <X className="h-3.5 w-3.5 shrink-0 text-destructive" />;
  }
  return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />;
}
