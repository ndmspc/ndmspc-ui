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
  ListTree,
  Loader2,
  Play,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { createdPathOf, dispatchFieldAction, failureOf, toolNameOf } from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import type { StackElement } from "../../explorer/stack";
import { stackOf } from "../../explorer/stack";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../../room/types";
import { messageOf, splitToolName } from "../../tools";
import { cn } from "../../utils";
import NdmspcCombinationTree from "../NdmspcCombinationTree";
import JsonTree from "../NdmspcRoom/JsonTree";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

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
  /** Called with the path to select — a picked configuration, a created step, or a parent after a delete. */
  onSelect: (path: string[]) => void;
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
  onSelect,
  className,
}: NdmspcCombinationEditorProps) {
  const elements = stackOf({ roots, path, tools, workspace, readOnly });
  const blocked = blockReason(readOnly, tools, toolsLoading, toolsError, toolsHint);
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

  /** Opening anything by hand is taking the decision back, so Auto goes off with it — the checkbox
   *  beside the controls then says who is deciding. */
  const openByHand = (next: Set<number>) => {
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

  const anyOpen = elements.some((one) => shown.has(one.depth));
  /** Whether the whole tree is open in a dialog, to pick another combination from it. */
  const [browsing, setBrowsing] = useState(false);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {title}
        {/* The pane's own controls, together at the right: pick another combination from the tree, and
            Auto (only the step being worked on stays open) beside the one button that collapses or opens
            the lot, which takes Auto off since that is the same decision made by hand. Shown for a single
            step too, so the header does not come and go as steps are added. */}
        {elements.length > 0 ? (
          <span className="ml-auto flex items-center gap-1.5">
            {/* With one combination there is nothing to choose: the stack already walks it. */}
            {roots.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setBrowsing(true)}
                title="Choose a combination"
                aria-label="Choose a combination"
              >
                <ListTree className="h-3.5 w-3.5" />
              </Button>
            ) : null}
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
                // The fields are reseeded when the step being described changes, so a pick lands.
                key={`${element.action}:${element.nodeId}`}
                session={session}
                element={element}
                path={path}
                open={shown.has(element.depth)}
                onToggle={() => toggle(element.depth)}
                readOnly={readOnly}
                onSelect={onSelect}
                onRan={(nodeId) => setRan((previous) => new Set(previous).add(nodeId))}
              />
            ))}
            {blocked.text !== "" ? <Notice {...blocked} /> : null}
          </div>
        )}
      </div>

      {/* The whole tree, for choosing among many combinations: the stack below is about one branch, and
          this is where another one is picked. Picking a step loads it into the stack and closes. */}
      {browsing ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) setBrowsing(false);
          }}
        >
          <DialogContent className="flex h-[70vh] w-[min(90vw,36rem)] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 sm:max-w-none">
            <DialogHeader className="border-b border-border px-4 py-3">
              <DialogTitle className="text-sm font-bold uppercase">
                Choose a combination
              </DialogTitle>
              <p className="text-[11px] text-muted-foreground">Pick a step to load it here.</p>
            </DialogHeader>
            <NdmspcCombinationTree
              session={session}
              title="Combinations"
              {...(group === undefined || group === "" ? {} : { group })}
              {...(path.length === 0 ? {} : { selectedId: path[path.length - 1] })}
              onSelectPath={(next) => {
                onSelect(next);
                setBrowsing(false);
              }}
              className="min-h-0 flex-1"
            />
          </DialogContent>
        </Dialog>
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
  onRan,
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
  /** Called with the node id a run produced, once it succeeded. */
  onRan: (nodeId: string) => void;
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

  // The same Run the Inspector offers: identical arguments are the same instance (the server refreshes
  // it), changed ones are a new instance and come back as a sibling — which is why the path the server
  // resolved is handed up rather than assumed.
  const run = () => {
    if (element.tool === undefined) return;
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
          onSelect(created);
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
        <span className="shrink-0 text-[11px] font-bold tracking-tight text-muted-foreground uppercase">
          {short}
        </span>
        {/* The configurations at this level *are* this step's name, so the picker sits where the name
            would be rather than being repeated down in the settings. Picking one selects that node, which
            is what re-scopes the element under it; "New step" puts this level back to describing
            something not created yet. */}
        {element.options.length === 0 ? (
          <span
            className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground"
            title={element.action}
          >
            {picked === undefined ? "not created yet" : picked.label}
          </span>
        ) : (
          <Select
            items={{
              ...(readOnly ? {} : { [NEW_STEP]: "New step" }),
              ...Object.fromEntries(element.options.map((one) => [one.id, one.label])),
            }}
            value={element.nodeId === "" ? NEW_STEP : element.nodeId}
            onValueChange={(next: string | null) => {
              if (next === null) return;
              onSelect(next === NEW_STEP ? parentPath : [...parentPath, next]);
            }}
          >
            <SelectTrigger className="h-6 min-w-0 flex-1 rounded-sm border-none bg-muted/30 px-2 text-[10px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {readOnly ? null : (
                <SelectItem value={NEW_STEP} label="New step" className="text-[10px]">
                  New step
                </SelectItem>
              )}
              {element.options.map((one) => (
                <SelectItem key={one.id} value={one.id} label={one.label} className="text-[10px]">
                  {one.label}
                  <span className="ml-1 font-mono text-muted-foreground">{one.id}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
        <div className="ml-1 space-y-3 border-l border-primary/10 pb-2 pl-3">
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
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || element.tool === undefined}
                  onClick={run}
                  title={`Run ${element.action}`}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Run
                </Button>
              </>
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
