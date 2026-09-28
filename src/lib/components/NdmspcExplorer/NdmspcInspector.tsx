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
  failureOf,
  rootTools,
  toolNameOf,
  withLiveDefaults,
} from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode, NdmspcWorkspace } from "../../room/types";
import { defaultArguments, messageOf, splitToolName } from "../../tools";
import { Button } from "../ui/button";
import JsonTree from "../NdmspcRoom/JsonTree";

export interface NdmspcInspectorProps {
  /** The room's session; actions are invoked over its one websocket. */
  session: NdmspcRoomSession;
  /** The room's tools (from `tools/list`), for the schemas and the dependency order. */
  tools: NdmspcMcpTool[];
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
              session={session}
              node={node}
              path={path}
              canDelete={blocked.text === ""}
              onDeleted={() => onSelect(path.slice(0, -1))}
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
  if (readOnly) {
    return { text: "Read-only session: this link cannot create combinations.", error: false };
  }
  if (tools.length > 0) return { text: "", error: false };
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
    return (
      <p className="text-[11px] text-muted-foreground">
        This room's tools do not form combinations.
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
            key={`${tool.name}:${defaultsKey(schema)}`}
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
              key={`${tool.name}:${defaultsKey(schema)}`}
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
    <div className="space-y-2 rounded-lg border border-border p-2.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-foreground">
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
      <SchemaFields schema={schema} values={values} onChange={setValues} disabled={busy} />
      {tool.description !== "" ? (
        <p className="text-[10px] text-muted-foreground">{tool.description}</p>
      ) : null}
      {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
    </div>
  );
}

/** The node's own account: its arguments, its state, and a **Delete**. */
function NodeDetails({
  session,
  node,
  path,
  canDelete,
  onDeleted,
}: {
  session: NdmspcRoomSession;
  node: NdmspcCombinationNode;
  path: string[];
  /** Whether this session may delete at all (a read-only link, or no tools, may not). */
  canDelete: boolean;
  onDeleted: () => void;
}) {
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

  return (
    <div className="space-y-2 rounded-lg border border-border p-2.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-foreground">This step</span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {node.action} · {node.id}
        </span>
      </div>
      {node.params !== undefined ? (
        <div>
          <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Arguments</p>
          <JsonTree value={node.params} />
        </div>
      ) : null}
      {node.state !== undefined ? (
        <div>
          <p className="text-[10px] tracking-wide text-muted-foreground uppercase">State</p>
          <JsonTree value={node.state} />
        </div>
      ) : null}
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

/** The path a create reported, so the new node can be selected. */
function createdPathOf(payload: unknown): string[] | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const combination = (payload as Record<string, unknown>)["combination"];
  if (typeof combination !== "object" || combination === null) return undefined;
  const path = (combination as Record<string, unknown>)["path"];
  if (!Array.isArray(path)) return undefined;
  const ids = path.filter((id): id is string => typeof id === "string");
  return ids.length > 0 ? ids : undefined;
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

/**
 * A form's identity: it is remounted when the server's defaults for it change, so a form opened
 * before the room's answer arrives still starts from the live values. Typing does not change this
 * key — only the server's defaults do.
 */
function defaultsKey(schema: Record<string, unknown> | undefined): string {
  return JSON.stringify(defaultArguments(schema));
}
