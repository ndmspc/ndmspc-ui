/**
 * NDMSPC UI — `NdmspcCombinationTree`.
 *
 * The room's combination tree: every action instance the session created, nested under the one it
 * depends on — an open, the reshapes under it, the maps under those — with the active combination
 * marked. It reads the tree the server pushes in an `ngnt` frame, so it shares the room's single
 * websocket and needs none of its own.
 */
import { ChevronDown, ChevronRight, Network, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import type { NdmspcCombinationNode } from "../../room/types";
import { groupOfAction } from "../../explorer/group";
import { controlToolName } from "../../tools";
import { cn } from "../../utils";
import { Button } from "../ui/button";

/**
 * A combination the user has started but the room does not have yet: the **+** adds one so the tree
 * shows where the new root will be, and the Inspector's form creates it (the room's tree then carries
 * it for real). It is the panel's own, not the server's — see the Explorer.
 */
export interface NdmspcCombinationDraft {
  /** A local id, distinct from any node the room reports. */
  id: string;
  /** What the row reads as (the action's short name until the room names it). */
  label: string;
}

export interface NdmspcCombinationTreeProps {
  /** The room session whose `ngnt` frames carry the tree. */
  session: NdmspcRoomSession;
  /** Heading above the tree. */
  title?: string;
  /**
   * Show only the combinations of this tool group (`ngnt`, `schema`, …): the room's tree holds every
   * group's nodes, and this view is about one group at a time. A node in another group is still shown
   * while it hangs under one of these — a chain is not cut in half.
   */
  group?: string;
  /** The action that starts a combination in the shown group: the empty state and the **+**. */
  startAction?: string;
  /** The selected node's id, when a parent owns the selection. */
  selectedId?: string;
  /** Called with the node's path (ids) when one is selected. */
  onSelectPath?: (path: string[]) => void;
  /** Combinations started but not created yet, shown after the created ones. */
  drafts?: NdmspcCombinationDraft[];
  /** Called when a draft's **×** is pressed, to drop it. */
  onRemoveDraft?: (id: string) => void;
  /**
   * Called when the header's **+** is pressed: start another combination. The parent decides what
   * that means (the Explorer adds a draft); without one, no **+** is shown.
   */
  onAdd?: () => void;
  className?: string;
}

export default function NdmspcCombinationTree({
  session,
  title = "Combinations",
  group,
  startAction = "",
  selectedId,
  onSelectPath,
  drafts = [],
  onRemoveDraft,
  onAdd,
  className,
}: NdmspcCombinationTreeProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const combinations = state.combinations;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [internalSelected, setInternalSelected] = useState("");
  // A parent that passes `selectedId` owns the selection; without one the tree keeps its own.
  const selected = selectedId ?? internalSelected;

  const allRoots = combinations?.roots ?? [];
  // One group at a time: only the combinations this group starts. Descendants are shown whatever group
  // they belong to, because they hang under a root of this one.
  const roots =
    group === undefined || group === ""
      ? allRoots
      : allRoots.filter((node) => groupOfAction(node.action) === group);
  const active = combinations?.active ?? [];
  const activeId = active.length > 0 ? active[active.length - 1] : "";
  // The room's own action that starts a combination — the only name this panel ever shows.
  const start = startAction;
  // The room's sessions — one per open file, i.e. one per root — as the room names them. The tree shows
  // them as its top level, so a combination reads as "session → file → step → …", and picking a session
  // switches the room to it (the room's session is shared, so every view follows).
  const sessions =
    group === undefined || group === ""
      ? state.sessions
      : state.sessions.filter((one) => one.group === group);
  const sessionNameFor = (rootId: string, fallback: string): string =>
    sessions.find((one) => one.id === rootId)?.label ?? fallback;
  const switchSession = (id: string) => {
    if (id === "" || id === state.activeSession) return;
    void session
      .invoke(controlToolName(state.tools, "session"), { method: "PATCH", session: id })
      .catch(() => {});
  };

  const toggle = (id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const select = (id: string, path: string[]) => {
    setInternalSelected(id);
    onSelectPath?.(path);
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <Network className="h-3.5 w-3.5" />
        {title}
        <span className="ml-auto normal-case">{countNodes(roots)}</span>
        {onAdd === undefined || start === "" ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onAdd}
            title={`Add a combination (${start})`}
            aria-label="Add a combination"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        {roots.length === 0 && drafts.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">
            No combinations yet.
            {/* The action that starts one is whatever the room's tools say — not a name of ours. */}
            {start === "" ? null : (
              <>
                {" Run "}
                <span className="font-mono">{start}</span>
                {" to create one."}
              </>
            )}
          </p>
        ) : (
          <>
            {roots.map((node) => (
              <div key={node.id}>
                {/* The session the room made for this combination, one level above its file. */}
                <SessionRow
                  name={sessionNameFor(node.id, node.label !== "" ? node.label : node.id)}
                  active={node.id === state.activeSession}
                  onSelect={() => switchSession(node.id)}
                />
                <CombinationNode
                  node={node}
                  depth={1}
                  path={[]}
                  selected={selected}
                  activeId={activeId}
                  collapsed={collapsed}
                  onSelect={select}
                  onToggle={toggle}
                />
              </div>
            ))}
            {drafts.map((draft) => (
              <div key={draft.id} className="flex items-start gap-0.5">
                <span className="mt-1.5 w-4 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onSelectPath?.([draft.id])}
                  title="Not created yet"
                  className={cn(
                    "block flex-1 rounded-md border border-dashed border-border px-2 py-1.5 text-left text-xs transition-colors",
                    selected === draft.id
                      ? "bg-primary/10 text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span className="block truncate font-medium">{draft.label}</span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    not created yet
                  </span>
                </button>
                {onRemoveDraft === undefined ? null : (
                  <button
                    type="button"
                    onClick={() => onRemoveDraft(draft.id)}
                    title="Discard"
                    aria-label="Discard"
                    className="mt-1.5 shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The session a combination belongs to — the tree's top level. Picking it switches the room to that
 * session (the room's session is shared, so every view follows), which is the quick way to jump between
 * the room's open files and their combinations.
 */
function SessionRow({
  name,
  active,
  onSelect,
}: {
  name: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <div className="flex items-start gap-0.5">
      <span className="mt-1.5 w-4 shrink-0" aria-hidden="true" />
      <button
        type="button"
        onClick={onSelect}
        title={active ? "The room is on this session" : "Switch the room to this session"}
        className={cn(
          "block flex-1 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold tracking-tight uppercase transition-colors",
          active ? "text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <span className="flex items-center gap-1.5">
          <span className="truncate">{name}</span>
          {active ? (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
              title="Active session"
            />
          ) : null}
        </span>
      </button>
    </div>
  );
}

/**
 * One node of the combination tree: the instance, a chevron when something was created under it,
 * and its children nested below (indented by `depth`).
 */
function CombinationNode({
  node,
  depth,
  path,
  selected,
  activeId,
  collapsed,
  onSelect,
  onToggle,
}: {
  node: NdmspcCombinationNode;
  depth: number;
  path: string[];
  selected: string;
  activeId: string;
  collapsed: Set<string>;
  onSelect: (id: string, path: string[]) => void;
  onToggle: (id: string) => void;
}) {
  const nodePath = [...path, node.id];
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(node.id);
  const isActive = node.id === activeId;
  const action = node.action.slice(node.action.indexOf("/") + 1);

  // Bring a node into view when it becomes selected — a combination created just now is usually
  // below the fold, and a row the user cannot see reads as "nothing happened".
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected === node.id) row.current?.scrollIntoView({ block: "nearest" });
  }, [selected, node.id]);

  return (
    <div>
      <div ref={row} className="flex items-start gap-0.5" style={{ paddingLeft: depth * 12 }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            title={isCollapsed ? "Expand" : "Collapse"}
            aria-expanded={!isCollapsed}
            className="mt-1.5 shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            {isCollapsed ? (
              <ChevronRight className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="mt-1.5 w-4 shrink-0" aria-hidden="true" />
        )}
        <button
          type="button"
          title={node.action}
          onClick={() => onSelect(node.id, nodePath)}
          className={cn(
            "block flex-1 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
            selected === node.id
              ? "bg-primary/10 text-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium">{node.label === "" ? action : node.label}</span>
            {isActive ? (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                title="Live combination"
              />
            ) : null}
          </span>
          <span className="mt-0.5 block text-[10px] text-muted-foreground">
            <span className="font-mono">{action}</span>
            {node.id === "" ? "" : ` · ${node.id}`}
          </span>
        </button>
      </div>
      {hasChildren && !isCollapsed ? (
        <div>
          {node.children.map((child) => (
            <CombinationNode
              key={child.id}
              node={child}
              depth={depth + 1}
              path={nodePath}
              selected={selected}
              activeId={activeId}
              collapsed={collapsed}
              onSelect={onSelect}
              onToggle={onToggle}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The number of nodes in a forest, for the header count. */
function countNodes(nodes: NdmspcCombinationNode[]): number {
  let total = 0;
  for (const node of nodes) total += 1 + countNodes(node.children);
  return total;
}
