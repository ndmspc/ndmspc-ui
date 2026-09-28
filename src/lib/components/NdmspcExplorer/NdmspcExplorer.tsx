/**
 * NDMSPC UI — `NdmspcExplorer`.
 *
 * The combination manager: every action instance the session created, nested by dependency (a file,
 * the reshapes under it, the maps under those, the spectra under a map), and, beside it, the
 * **Inspector** for the selected path — the step's arguments and what may be added to it.
 *
 * It is master–detail over the room's one websocket: the tree on the left is the pushed
 * `payload.combinations`, and both halves invoke through the same session. The tree's header carries
 * a **+** that starts another combination: it adds a **draft** row (so the user sees the new root
 * immediately, before anything is created), the Inspector fills its form in, and **Run** creates it —
 * the room's tree then carries it and the draft goes away. Ported in spirit from the legacy `app_old`
 * Inspector + workspace rail, reworked around the server's combination tree.
 */
import { useRef, useSyncExternalStore, useState } from "react";

import { rootTools } from "../../explorer/actions";
import type { NdmspcMcpTool } from "../../mcp";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode } from "../../room/types";
import { splitToolName } from "../../tools";
import { cn } from "../../utils";
import NdmspcCombinationTree from "../NdmspcCombinationTree";
import type { NdmspcCombinationDraft } from "../NdmspcCombinationTree";
import NdmspcInspector from "./NdmspcInspector";

export interface NdmspcExplorerProps {
  /** The room session whose `ngnt` frames carry the combination tree. */
  session: NdmspcRoomSession;
  /** Heading above the tree. */
  title?: string;
  /**
   * Whether the link this session was opened with may only read. A read-only room refuses every
   * writing action, so the Explorer offers none — it says so rather than letting a form fail. The
   * room knows this (its access level); the session alone cannot tell.
   */
  readOnly?: boolean;
  className?: string;
}

/** A combination started but not created yet: the action that will create it, and a local id. */
interface Draft {
  id: string;
  /** The tool (by name) whose form will create it. */
  tool: string;
}

export default function NdmspcExplorer({
  session,
  title = "Explorer",
  readOnly = false,
  className,
}: NdmspcExplorerProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  /** The selected path, as node ids from a root down — or a single draft id. */
  const [selection, setSelection] = useState<string[]>([]);
  /** Roots the user has started but not created yet. */
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const nextDraft = useRef(0);

  const roots = state.combinations?.roots ?? [];
  const startTool = rootTools(state.tools).at(0);

  // The draft the selection names, if it names one (a draft id is not a node the room reported).
  const draft = selection.length === 1 ? drafts.find((one) => one.id === selection[0]) : undefined;
  const draftTool =
    draft === undefined ? undefined : state.tools.find((tool) => tool.name === draft.tool);

  // Resolve the selection against the tree as it is now: a node may have been deleted, or the tree
  // replaced by a restore, in which case the selection shortens to what still exists.
  const chain = resolveChain(roots, selection);
  const selectedId = chain.length > 0 ? chain[chain.length - 1].id : draft?.id;

  const addDraft = () => {
    if (startTool === undefined) return;
    nextDraft.current += 1;
    const id = `draft-${nextDraft.current}`;
    setDrafts((current) => [...current, { id, tool: startTool.name }]);
    setSelection([id]);
  };

  const removeDraft = (id: string) => {
    setDrafts((current) => current.filter((one) => one.id !== id));
    setSelection((current) => (current.length === 1 && current[0] === id ? [] : current));
  };

  // A create from a draft makes it real: drop the draft and select the node the room reported.
  const created = (path: string[]) => {
    if (draft !== undefined) removeDraft(draft.id);
    setSelection(path);
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col md:flex-row", className)}>
      <NdmspcCombinationTree
        session={session}
        title={title}
        selectedId={selectedId}
        onSelectPath={setSelection}
        drafts={drafts.map((one): NdmspcCombinationDraft => ({
          id: one.id,
          label: draftLabel(one, state.tools),
        }))}
        onRemoveDraft={removeDraft}
        // A new combination is a new root; a read-only link (or a room with no start action) cannot
        // add one, so no **+** is offered.
        {...(readOnly || startTool === undefined ? {} : { onAdd: addDraft })}
        className="min-h-0 flex-1 border-b border-border md:max-w-[45%] md:border-b-0 md:border-r"
      />
      <NdmspcInspector
        session={session}
        tools={state.tools}
        toolsLoading={state.toolsLoading}
        toolsError={state.toolsError}
        toolsHint={state.toolsHint}
        workspace={state.workspace}
        readOnly={readOnly}
        draftTool={draftTool}
        chain={chain}
        onSelect={setSelection}
        onCreated={created}
      />
    </div>
  );
}

/** A draft row's label: the action's short name, until the room names the node it becomes. */
function draftLabel(draft: Draft, tools: NdmspcMcpTool[]): string {
  const tool = tools.find((candidate) => candidate.name === draft.tool);
  return tool === undefined ? draft.tool : splitToolName(tool.name).action;
}

/** Walk `path` down `roots`, stopping at the first id that is no longer there. */
function resolveChain(roots: NdmspcCombinationNode[], path: string[]): NdmspcCombinationNode[] {
  const chain: NdmspcCombinationNode[] = [];
  let level = roots;
  for (const id of path) {
    const node = level.find((candidate) => candidate.id === id);
    if (node === undefined) break;
    chain.push(node);
    level = node.children;
  }
  return chain;
}
