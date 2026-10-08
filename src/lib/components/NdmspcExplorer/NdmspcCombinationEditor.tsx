/**
 * NDMSPC UI — `NdmspcCombinationEditor`.
 *
 * The Explorer's working pane: the combination as a **stack of elements**, one per level — the file,
 * the reshapes under it, the maps under those. Each element carries its own arguments and, beside them,
 * the configurations that already exist at that level, so a step that has been used before is picked
 * rather than typed again. Picking a configuration loads its arguments into the element; a level with
 * nothing to pick starts from the server's live defaults.
 *
 * Modelled on the legacy `app_old` Inspector (`components/forms/SidebarForm.tsx`), which showed a
 * combination the same way — one collapsible section per step, the pipeline legible at a glance — but
 * driven here by the room's own tree and schemas. The rules for what a level offers live in
 * `explorer/stack.ts`, away from this file, because they are the part worth testing.
 */
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Loader2,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import {
  childTools,
  createdPathOf,
  dispatchFieldAction,
  failureOf,
  toolNameOf,
} from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import type { StackDraft, StackElement } from "../../explorer/stack";
import { carriedDrafts, stackOf } from "../../explorer/stack";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../../room/types";
import { defaultArguments, messageOf, splitToolName } from "../../tools";
import { cn } from "../../utils";
import JsonTree from "../NdmspcRoom/JsonTree";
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
  /** The group being shown, so the browser below lists the same one. */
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
  /** The picked node ids, root first: the branch the stack walks. */
  path: string[];
  /** The room's live chain (`combinations.active`), to tell a live step from one needing a rerun. */
  active?: string[];
  /** The session the pane is on (its root's id): the run dialog lists only that session's combination. */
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
  /** Called with the path to select — a picked configuration, a created step, or a parent after a delete. */
  onSelect: (path: string[]) => void;
  /** The action a fresh level should describe (a tour's "open this tool's step"); "" when none. */
  prefer?: string;
  /** Whether a tour is opening a step: reveal the next form even before its **+** is pressed. */
  focus?: boolean;
  /** The values a tour opens the preferred step's form with (else the room's live defaults). */
  preferParams?: Record<string, unknown>;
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
  path,
  active = [],
  sessionId,
  sessionIds,
  runOpen,
  onRunClose,
  onSelect,
  prefer = "",
  focus = false,
  preferParams,
  className,
}: NdmspcCombinationEditorProps) {
  const blocked = blockReason(readOnly, tools, toolsLoading, toolsError, toolsHint);
  /**
   * The steps the user saved in the pane, by level: the configuration being built forward. A save holds
   * the step's arguments on the client rather than running it — the header Run then creates the chain.
   */
  const [saved, setSaved] = useState<Record<number, StackDraft>>({});
  /** Whether the branch is showing the next action's form, revealed by a step's **+**. */
  const [adding, setAdding] = useState(false);
  const elements = stackOf({
    roots,
    path,
    tools,
    workspace,
    readOnly,
    showNext: adding || focus,
    saved,
    ...(prefer === "" ? {} : { prefer }),
    ...(preferParams === undefined ? {} : { preferParams }),
  });
  // The element being worked on: the first one that describes a step that does not exist yet, else the
  // deepest. It is the one that starts open, so the stack reads as a summary with the live step in
  // front. Which elements are open is the pane's business rather than each element's, since collapsing
  // them all is one action about all of them.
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

  /** Looking at a step (or picking one): the next action's form is not what was asked for, so it goes. */
  const select = (next: string[]) => {
    setAdding(false);
    setSaved({});
    onSelect(next);
  };

  /** Asking for a step that does not exist at this level: show its create form there. */
  const newStepAt = (depth: number) => {
    setAdding(true);
    setSaved((current) => withoutSavedFrom(current, depth));
    onSelect(path.slice(0, depth));
  };

  /** Asking for the next step under this one: keep the branch and show the form below it. */
  const addNextAt = (depth: number) => {
    setAdding(true);
    setSaved((current) => withoutSavedFrom(current, depth + 1));
    onSelect(path.slice(0, depth + 1));
  };

  /**
   * Holding a step's configuration. The merged **Save & Run** stores it before running, so a refused run
   * does not lose it: the step stays saved (and shown as such) until it succeeds or the pane moves on.
   */
  const saveStep = (depth: number, action: string, values: Record<string, unknown>) => {
    setSaved((current) => ({ ...current, [depth]: { action, values } }));
  };

  /**
   * A step that ran: the branch grew, so the pane moves on — and a run that replaced a node carries the
   * chain that hung below it along, so the tail is not lost (see {@link carriedFrom}).
   */
  const advance = (next: string[]) => {
    const created = next.length - 1;
    setSaved((current) => {
      const kept: Record<number, StackDraft> = {};
      for (const [key, value] of Object.entries(current)) {
        const depth = Number(key);
        if (depth > created) kept[depth] = value;
      }
      return { ...kept, ...carriedDrafts(roots, path, next) };
    });
    setAdding(true);
    onSelect(next);
  };

  const anyOpen = elements.some((one) => shown.has(one.depth));
  // The run dialog: the room bar owns it (so a combination can be run from there) when it passes `runOpen`,
  // otherwise the pane keeps its own.
  const [ownRunOpen, setOwnRunOpen] = useState(false);
  const showRun = runOpen ?? ownRunOpen;
  const closeRun = () => {
    setOwnRunOpen(false);
    onRunClose?.();
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {title}
        {/* The pane's own controls, together at the right: Auto (only the step being worked on stays open)
            beside the one button that collapses or opens the lot, which takes Auto off since that is the
            same decision made by hand. Shown for a single step too, so the header does not come and go. */}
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
                  Auto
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
                // The fields are reseeded when the step being described changes, so a pick lands; the
                // level is part of the key too, so a level keeps its own values as the stack grows; and
                // the server's defaults are part of it, so a form mounts empty and is reseeded when the
                // step it follows publishes them (the room sends them a moment after the run's reply,
                // which is what fills `map` once `reshape` has run).
                key={`${element.depth}:${element.action}:${element.nodeId}:${defaultsKey(element.schema)}`}
                session={session}
                element={element}
                path={path}
                open={shown.has(element.depth)}
                onToggle={() => toggle(element.depth)}
                readOnly={readOnly}
                onSelect={select}
                onNewStep={() => newStepAt(element.depth)}
                onAdvanced={advance}
                {...(readOnly
                  ? {}
                  : {
                      onSave: (values: Record<string, unknown>) =>
                        saveStep(element.depth, element.action, values),
                    })}
                {...(readOnly ||
                (element.nodeId === "" && element.draft !== true) ||
                childTools(tools, element.action).length === 0
                  ? {}
                  : { onAdd: () => addNextAt(element.depth) })}
                onRan={(nodeId) => setRan((previous) => new Set(previous).add(nodeId))}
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
          onSelect={select}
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
  open,
  onToggle,
  readOnly,
  onSelect,
  onNewStep,
  onSave,
  onAdvanced,
  onAdd,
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
  /** Called when the picker's "New step" is chosen: describe a step not created at this level. */
  onNewStep: () => void;
  /** Called with the fields' values before a run: hold the configuration so a refusal does not lose it. */
  onSave?: (values: Record<string, unknown>) => void;
  /** Called with the path a successful run produced, so the pane can move on to the next step. */
  onAdvanced: (path: string[]) => void;
  /** Called when **+** is pressed: reveal the next action's form below this step. */
  onAdd?: () => void;
  /** Called with the node id a run produced, once it succeeded. */
  onRan: (nodeId: string) => void;
  /** Whether this element describes a step not created yet: the tutorial anchors Save & Run here. */
  anchor?: boolean;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => element.values);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Where this step hangs: everything picked above it (the roots for the first element).
  const parentPath = path.slice(0, element.depth);
  const here = element.nodeId === "" ? undefined : [...parentPath, element.nodeId];
  const picked = element.options.find((one) => one.id === element.nodeId);
  const short =
    element.tool === undefined ? element.action : splitToolName(element.tool.name).action;

  // **Save & Run**: hold the configuration, then create/refresh the step. Identical arguments are the
  // same instance (the server refreshes it), changed ones are a new instance and come back as a sibling —
  // which is why the path the server resolved is handed up rather than assumed. Running is also what fills
  // the server's defaults for the step below, so the pane moves on to it when this succeeds.
  const commit = () => {
    if (element.tool === undefined) return;
    onSave?.(values);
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
      <div className="flex items-center gap-1.5">
        {/* The step's own name opens and closes it, as the chevron at the row's end does. */}
        <button
          type="button"
          onClick={onToggle}
          title={open ? "Collapse" : "Expand"}
          aria-expanded={open}
          className="shrink-0 rounded text-[11px] font-bold tracking-tight text-muted-foreground uppercase transition-colors hover:text-foreground"
        >
          {short}
        </button>
        {element.draft === true ? (
          <span
            className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] tracking-wide text-amber-600 uppercase"
            title="Saved here, not created on the room yet"
          >
            saved
          </span>
        ) : null}
        {/* The configurations at this level *are* this step's name, so the picker sits where the name
            would be rather than being repeated down in the settings. Picking one selects that node, which
            is what re-scopes the element under it; "New step" puts this level back to describing
            something not created yet. */}
        {element.options.length === 0 ? (
          <span
            className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground"
            title={element.action}
          >
            {picked === undefined ? "Step: not created yet" : `Step: ${picked.label}`}
          </span>
        ) : (
          <Select
            items={{
              ...(readOnly ? {} : { [NEW_STEP]: "New step" }),
              ...Object.fromEntries(element.options.map((one) => [one.id, `Step: ${one.label}`])),
            }}
            value={element.nodeId === "" ? NEW_STEP : element.nodeId}
            onValueChange={(next: string | null) => {
              if (next === null) return;
              if (next === NEW_STEP) onNewStep();
              else onSelect([...parentPath, next]);
            }}
          >
            <SelectTrigger className="h-6 min-w-0 flex-1 rounded-sm border-none bg-muted/30 px-2 text-[10px]">
              {/* Say it is a step, not the step's own attribute (the filename an `open` takes, say). */}
              <SelectValue>
                {element.nodeId === "" ? "New step" : `Step: ${picked?.label ?? element.nodeId}`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {readOnly ? null : (
                <SelectItem value={NEW_STEP} label="New step" className="text-[10px]">
                  New step
                </SelectItem>
              )}
              {element.options.map((one) => (
                <SelectItem
                  key={one.id}
                  value={one.id}
                  label={`Step: ${one.label}`}
                  className="text-[10px]"
                >
                  {one.label}
                  <span className="ml-1 font-mono text-muted-foreground">{one.id}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {/* **+** reveals the next step's form without running anything; **Save & Run** (in the settings
            below) holds this step's configuration and runs it. */}
        {onAdd === undefined ? null : (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onAdd}
            title="Add the next step"
            aria-label="Add the next step"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        )}
        {readOnly || here === undefined ? null : confirming ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-6 px-2 text-[10px]"
              disabled={busy}
              onClick={remove}
              title="Delete this step and everything under it"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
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
            title="Delete this step and everything under it"
            aria-label="Delete this step"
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
          className="ml-1 space-y-3 border-l border-primary/10 pb-2 pl-3"
          {...(anchor ? { "data-tour": "step-form" } : {})}
        >
          {element.schema === undefined ? null : (
            <SchemaFields
              schema={element.schema}
              values={values}
              onChange={setValues}
              disabled={busy}
              onAction={(action) => {
                // Say why when the room refuses a click - a folder that will not expand, an object that
                // will not draw - on the step's own error line. Without it a refused click looks like a
                // dead control, and the reason is only in the message log.
                void dispatchFieldAction(session, action, parentPath)
                  .then((payload: unknown) => setError(failureOf(payload)))
                  .catch((reason: unknown) => setError(messageOf(reason)));
              }}
            />
          )}

          {/* A step that works through its own form has nothing to run: its tool says so, and the button
              and its note stay out (a click in the form is what does the work). */}
          <div className="flex flex-wrap items-center gap-2">
            {element.tool?.runButton === false ? null : (
              <Button
                type="button"
                size="sm"
                disabled={busy || element.tool === undefined}
                onClick={commit}
                title={`Save and run ${element.action}`}
                {...(anchor ? { "data-tour": "save-run" } : {})}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Save &amp; Run
              </Button>
            )}
          </div>

          {element.state === undefined ? null : (
            <div>
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">State</p>
              <JsonTree value={element.state} />
            </div>
          )}

          {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A form's identity: it is remounted when the room's defaults for it change, so a form that was opened
 * before the room's answer arrived still starts from the live values. Typing does not change this key —
 * only the room's defaults do.
 */
function defaultsKey(schema: Record<string, unknown> | undefined): string {
  return JSON.stringify(defaultArguments(schema));
}

/** Whether two open-step sets hold the same levels. */
function sameOpen(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const depth of a) if (!b.has(depth)) return false;
  return true;
}

/** The saved steps that are still ahead of `depth`: changing a level discards the ones saved under it. */
function withoutSavedFrom(
  current: Record<number, StackDraft>,
  depth: number,
): Record<number, StackDraft> {
  const next: Record<number, StackDraft> = {};
  for (const [key, value] of Object.entries(current)) {
    if (Number(key) < depth) next[Number(key)] = value;
  }
  return next;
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
  if (readOnly) {
    return { text: "Read-only session: this link cannot create combinations.", error: false };
  }
  if (tools.length > 0) return { text: "", error: false };
  if (toolsLoading) return { text: "Loading the room's tools…", error: false };
  if (toolsError !== "") return { text: toolsError, error: true };
  if (toolsHint !== "") return { text: toolsHint, error: false };
  return { text: "No tools reported by the room.", error: false };
}
