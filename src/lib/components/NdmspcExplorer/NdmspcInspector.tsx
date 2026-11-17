/**
 * NDMSPC UI — `NdmspcInspector`.
 *
 * The Explorer's detail pane: what the selected combination is, and what may be added to it.
 * A path with nothing selected offers the actions that start a combination (a new file); a selected
 * node offers the actions that may follow it, each as a form whose **Run** creates that child under
 * this node (`POST` with `path`), plus the node's own arguments/state and a **Delete** that drops
 * the node and everything under it.
 *
 * The forms come from each action's `inputSchema`, and the "what may follow what" from the tools'
 * `dependsOn` — the same data the server enforces, so the panel never offers a step the server
 * would refuse. Ported in spirit from the legacy `app_old` Inspector + `SidebarForm`.
 */
import { Loader2, Play, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  childTools,
  createdPathOf,
  dispatchFieldAction,
  failureOf,
  refreshStep,
  rootTools,
  toolNameOf,
  withLiveDefaults,
} from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import { formKey } from "../../explorer/formKey";
import { openToolStep } from "../../explorer/openToolStep";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../../room/types";
import { defaultArguments, messageOf, splitToolName } from "../../tools";
import Disclosure from "../common/Disclosure";
import JsonTree from "../common/JsonTree";
import { Button } from "../ui/button";

export interface NdmspcInspectorProps {
  /** The room's session; actions are invoked over its one websocket. */
  session: NdmspcRoomSession;
  /**
   * The tools of the group the Explorer is showing — what this pane offers as actions. The Explorer
   * owns the choice, since it is the group the whole view is about.
   */
  tools: NdmspcMcpTool[];
  /** Every tool, whichever group it is in: a selected node's own action may belong to another one. */
  allTools: NdmspcMcpTool[];
  /** Whether a tool listing is in flight (the room's tools arrive after it connects). */
  toolsLoading: boolean;
  /** The last tool-listing failure; empty when none. */
  toolsError: string;
  /** Why there is no list to fetch at all (e.g. a read-only link); empty when there is. */
  toolsHint: string;
  /** The workspace schema the server republishes — the source of the forms' live defaults. */
  workspace: NdmspcWorkspace | null;
  /** Whether this session may only read: it can create nothing, so no form is offered. */
  readOnly: boolean;
  /**
   * A root the user has started from the tree's **+** and not created yet: its form is shown instead
   * of the list of start actions, so the entry in the tree has something to fill in.
   */
  draftTool?: NdmspcMcpTool;
  /** The selected path, root → node; empty means nothing is selected. */
  chain: NdmspcCombinationNode[];
  /** Called with the path to select — after a delete (the parent) or a plain selection. */
  onSelect: (path: string[]) => void;
  /** Called with the new node's path after a create; the parent may also drop a draft. */
  onCreated: (path: string[]) => void;
  className?: string;
}

export default function NdmspcInspector({
  session,
  tools,
  allTools,
  toolsLoading,
  toolsError,
  toolsHint,
  workspace,
  readOnly,
  draftTool,
  chain,
  onSelect,
  onCreated,
  className,
}: NdmspcInspectorProps) {
  const node = chain.length > 0 ? chain[chain.length - 1] : undefined;
  const path = chain.map((step) => step.id);
  // Why this pane cannot offer anything to do — a read-only link, or tools that have not arrived
  // (or could not be listed). Saying it beats an empty pane, which reads as "it is broken".
  const blocked = blockReason(readOnly, tools, toolsLoading, toolsError, toolsHint);

  return (
    <div className={className ?? "flex min-h-0 flex-1 flex-col"}>
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        Inspector
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {node === undefined ? (
          blocked.text !== "" ? (
            <Notice {...blocked} />
          ) : draftTool !== undefined ? (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-foreground">New combination</h2>
              <ActionForm
                session={session}
                tool={draftTool}
                schema={actionSchema(draftTool, workspace)}
                path={[]}
                onCreated={onCreated}
              />
            </div>
          ) : (
            <RootActions
              session={session}
              tools={tools}
              workspace={workspace}
              onCreate={onCreated}
            />
          )
        ) : (
          <div className="space-y-4">
            <Breadcrumb chain={chain} />
            {blocked.text !== "" ? (
              <Notice {...blocked} />
            ) : (
              <ChildActions
                session={session}
                tools={tools}
                workspace={workspace}
                node={node}
                path={path}
                onCreate={onCreated}
              />
            )}
            <NodeDetails
              key={node.id}
              session={session}
              node={node}
              tools={allTools}
              workspace={workspace}
              path={path}
              canDelete={blocked.text === ""}
              onDeleted={() => onSelect(path.slice(0, -1))}
              onCreated={onCreated}
            />
          </div>
        )}
      </div>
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
 * Why the Inspector cannot offer an action, or an empty reason when it can.
 *
 * The tools are what say which actions exist, and they are fetched after the connection opens (and
 * are not fetched at all over a link that may not write), so "no forms" has three different causes
 * that must not look the same.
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

/** The actions that start a combination, offered when nothing is selected. */
function RootActions({
  session,
  tools,
  workspace,
  onCreate,
}: {
  session: NdmspcRoomSession;
  tools: NdmspcMcpTool[];
  workspace: NdmspcWorkspace | null;
  onCreate: (path: string[]) => void;
}) {
  const roots = rootTools(tools);
  if (roots.length === 0) {
    // A group where nothing declares `dependsOn` is a set of plain tools: they belong to the Tools
    // panel. Saying that beats the room appearing to have no combinations at all, when it is only the
    // group shown here that has none.
    return (
      <p className="text-[11px] text-muted-foreground">
        The tools shown here are not part of a combination — a plain tool appears in the Tools panel
        instead.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">Start a combination</h2>
      {roots.map((tool) => {
        const schema = actionSchema(tool, workspace);
        return (
          <ActionForm
            key={`${tool.name}:${formKey(schema)}`}
            session={session}
            tool={tool}
            schema={schema}
            path={[]}
            onCreated={onCreate}
          />
        );
      })}
    </div>
  );
}

/** The actions that may be created under the selected node. */
function ChildActions({
  session,
  tools,
  workspace,
  node,
  path,
  onCreate,
}: {
  session: NdmspcRoomSession;
  tools: NdmspcMcpTool[];
  workspace: NdmspcWorkspace | null;
  node: NdmspcCombinationNode;
  path: string[];
  onCreate: (path: string[]) => void;
}) {
  const children = childTools(tools, node.action);
  return (
    <div className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">Add to “{labelOf(node)}”</h2>
      {children.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">Nothing follows this step.</p>
      ) : (
        children.map((tool) => {
          const schema = actionSchema(tool, workspace);
          return (
            <ActionForm
              key={`${tool.name}:${formKey(schema)}`}
              session={session}
              tool={tool}
              schema={schema}
              path={path}
              onCreated={onCreate}
            />
          );
        })
      )}
    </div>
  );
}

/** One action as a form: its arguments, and a **Run** that creates it under `path`. */
function ActionForm({
  session,
  tool,
  schema,
  path,
  onCreated,
}: {
  session: NdmspcRoomSession;
  tool: NdmspcMcpTool;
  /** The form's schema — the tool's, with the server's live defaults merged in. */
  schema: Record<string, unknown> | undefined;
  path: string[];
  onCreated?: (path: string[]) => void;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => defaultArguments(schema));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = () => {
    setBusy(true);
    setError("");
    const args = path.length > 0 ? { ...values, path } : values;
    void session
      .invoke(tool.name, args)
      .then((payload: unknown) => {
        // A refusal resolves with the handler's envelope; report it rather than letting the action
        // look like it did nothing.
        const failure = failureOf(payload);
        if (failure !== "") {
          setError(failure);
          return;
        }
        setValues(defaultArguments(schema));
        const created = createdPathOf(payload);
        if (created !== undefined) onCreated?.(created);
      })
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="mb-2 space-y-1.5 rounded-sm border border-border/20 bg-muted/10 p-2">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
          {splitToolName(tool.name).action}
        </span>
        <Button type="button" size="sm" className="ml-auto" disabled={busy} onClick={run}>
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          Run
        </Button>
      </div>
      <SchemaFields
        schema={schema}
        values={values}
        onChange={setValues}
        disabled={busy}
        onAction={(action) => dispatchFieldAction(session, action, path)}
        onBadge={(badge) => void openToolStep(session, badge.action)}
      />
      {tool.description !== "" ? (
        <p className="text-[10px] text-muted-foreground">{tool.description}</p>
      ) : null}
      {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
    </div>
  );
}

/** The node's own account: its arguments, its state, the **Run**, and a **Delete**. */
function NodeDetails({
  session,
  node,
  tools,
  workspace,
  path,
  canDelete,
  onDeleted,
  onCreated,
}: {
  session: NdmspcRoomSession;
  node: NdmspcCombinationNode;
  /** Every tool, not only the shown group's: the node's own action may belong to another group. */
  tools: NdmspcMcpTool[];
  workspace: NdmspcWorkspace | null;
  path: string[];
  /** Whether this session may delete at all (a read-only link, or no tools, may not). */
  canDelete: boolean;
  onDeleted: () => void;
  /** Called with the path a Run resolved to (this node when nothing changed). */
  onCreated: (path: string[]) => void;
}) {
  const tool = tools.find((candidate) => candidate.name === toolNameOf(node.action));
  const schema = tool === undefined ? undefined : actionSchema(tool, workspace);
  const [args, setArgs] = useState<Record<string, unknown>>(() =>
    typeof node.params === "object" && node.params !== null && !Array.isArray(node.params)
      ? { ...(node.params as Record<string, unknown>) }
      : {},
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = () => {
    setBusy(true);
    setError("");
    void session
      .invoke(toolNameOf(node.action), { method: "DELETE", path })
      .then((payload: unknown) => {
        // Only a delete that actually happened collapses the selection; a refusal (a read-only
        // link, an unknown node) is reported so it cannot look like a no-op.
        const failure = failureOf(payload);
        if (failure !== "") {
          setError(failure);
          return;
        }
        onDeleted();
      })
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  };

  // The same Run the create forms offer, against this node's parent: identical arguments are the same
  // instance (the server refreshes this node), changed ones are a different instance and come back as
  // its sibling — which is why the resolved path is handed up rather than assumed.
  const run = () => {
    if (tool === undefined) return;
    setBusy(true);
    setError("");
    void session
      .invoke(tool.name, { ...args, path: path.slice(0, -1) })
      .then((payload: unknown) => {
        const failure = failureOf(payload);
        if (failure !== "") {
          setError(failure);
          return;
        }
        const created = createdPathOf(payload);
        if (created !== undefined) onCreated(created);
      })
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="space-y-2 rounded-sm border border-border/20 bg-muted/10 p-2">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
          This step
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {node.action} · {node.id}
        </span>
      </div>
      {schema === undefined ? (
        node.params !== undefined ? (
          <div>
            <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Arguments</p>
            <JsonTree value={node.params} />
          </div>
        ) : null
      ) : (
        <div className="space-y-1.5">
          <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Arguments</p>
          {/* The node's own arguments as the fields that created them — the tool's schema — so a step
              that is already there is edited where it is being looked at, not in a JSON box. */}
          <SchemaFields
            schema={schema}
            values={args}
            onChange={setArgs}
            disabled={busy}
            onAction={(action) => dispatchFieldAction(session, action, path)}
            // The same re-draw the working pane offers: a field the server marks `refresh` changes what
            // this step shows, so the step is PATCHed with the form as it now stands.
            onRefresh={(next) => {
              if (tool === undefined) return;
              void refreshStep(session, tool.name, next, path)
                .then((payload: unknown) => setError(failureOf(payload)))
                .catch((reason: unknown) => setError(messageOf(reason)));
            }}
            onBadge={(badge) => void openToolStep(session, badge.action)}
          />
        </div>
      )}
      {/* What the step recorded for itself — the layer a drill landed on, the object a browser step picked —
          above the Run, as in the working pane: it is read before deciding to run the step, and behind its
          own heading so it costs one line when it is not being read. */}
      {node.state !== undefined ? (
        <Disclosure title="State">
          <JsonTree value={node.state} />
        </Disclosure>
      ) : null}
      {/* The Run is only offered when the step's own tool is known: without one there are no fields to run
          it with, and the arguments above are shown as a plain tree instead. */}
      {schema === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={run}>
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run
          </Button>
          <span className="text-[10px] text-muted-foreground">
            Same arguments refresh this step; changed ones create a sibling.
          </span>
        </div>
      )}
      {canDelete ? (
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <span className="text-[11px] text-destructive">
                Delete this step and everything under it?
              </span>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={remove}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirming(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
        </div>
      ) : null}
      {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
    </div>
  );
}

/** The path to the selected node, read as a trail of its labels. */
function Breadcrumb({ chain }: { chain: NdmspcCombinationNode[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
      {chain.map((step, index) => (
        <span key={step.id} className="flex items-center gap-1">
          {index > 0 ? <span aria-hidden="true">›</span> : null}
          <span className="max-w-[16rem] truncate" title={step.action}>
            {labelOf(step)}
          </span>
        </span>
      ))}
    </div>
  );
}

/** A node's display label: its own, or the action's short name when it has none. */
function labelOf(node: NdmspcCombinationNode): string {
  return node.label !== "" ? node.label : splitToolName(toolNameOf(node.action)).action;
}

/** The action's form schema: the tool's, with the server's live defaults merged in. */
function actionSchema(
  tool: NdmspcMcpTool,
  workspace: NdmspcWorkspace | null,
): Record<string, unknown> | undefined {
  const short = splitToolName(tool.name).action;
  return withLiveDefaults(tool.inputSchema, workspace?.properties?.[short]);
}
