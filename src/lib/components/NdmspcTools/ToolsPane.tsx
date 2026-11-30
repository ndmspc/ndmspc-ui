/**
 * NDMSPC UI — the tool panel both components render.
 *
 * Two panes: the tools on the left (flat, or one group at a time with a group
 * picker) and the invoke form on the right. Presentation only — the tools come
 * from the `api` its parent was handed by `ToolsSource`. A group is shown as its
 * dependency tree (a tool hangs under the tool it needs first); the flat list is
 * unchanged.
 */
import { ChevronDown, ChevronRight, Loader2, Play, RefreshCw, Wrench } from "lucide-react";
import { useState } from "react";

import type { NdmspcToolsApi } from "../../react";
import { roomJustUpdatedTo } from "../../rooms/justUpdated";
import { defaultArguments, formatToolResult, groupTools, messageOf, toolTree } from "../../tools";
import type {
  NdmspcToolEntry,
  NdmspcToolGroup,
  NdmspcToolNode,
  NdmspcToolsView,
} from "../../tools";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import GroupSelect from "./GroupSelect";

export interface ToolsPaneProps {
  /** The tools to show, and how to invoke them. */
  api: NdmspcToolsApi;
  /** Flat list of tools, or one group at a time. */
  view: NdmspcToolsView;
  /** Heading above the list. */
  title: string;
  /** Whether to show the panel's own refresh button. */
  showRefresh: boolean;
  /** Tool selected on first render, by full name (`ngnt_open`). */
  defaultTool?: string;
  /** Group selected on first render, by its name (`ngnt`). */
  defaultGroup?: string;
  /** Groups to show, in this order, when only some are wanted. */
  groups?: string[];
  /** The group to show, held by the caller; the pane keeps its own when this is unset. */
  group?: string;
  /** Called with the chosen group's name, so a caller can carry it across its own views. */
  onGroupChange?: (name: string) => void;
  /** Called with a tool's full name when the user picks it (not when a group picks its first). */
  onSelectTool?: (name: string) => void;
  className?: string;
}

export default function ToolsPane({
  api,
  view,
  title,
  showRefresh,
  defaultTool,
  defaultGroup,
  groups,
  group,
  onGroupChange,
  onSelectTool,
  className,
}: ToolsPaneProps) {
  const [selected, setSelected] = useState(defaultTool ?? "");
  const [chosenGroup, setChosenGroup] = useState<string | null>(defaultGroup ?? null);
  // `null` = the arguments are untouched, so they keep following the selected
  // tool's schema; editing takes over from there.
  const [editedArgs, setEditedArgs] = useState<string | null>(null);
  const [invokeError, setInvokeError] = useState("");
  const [invokeResult, setInvokeResult] = useState("");
  const [invoking, setInvoking] = useState(false);
  // Which nodes of the group tree are collapsed, by tool name. Empty = all expanded.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const ready = api.status === "ready";
  // The version the room was just rolled onto on its way in, when there was one: the wait below is the
  // first thing a viewer sees after an update they did not ask for line by line, so it names it.
  const justUpdated = roomJustUpdatedTo();
  const grouped = view === "group" ? orderGroups(groupTools(api.tools), groups) : [];
  const activeGroup =
    grouped.length === 0
      ? undefined
      : (grouped.find((entry) => entry.name === (group ?? chosenGroup)) ?? grouped[0]);
  const entries: NdmspcToolEntry[] =
    view === "group"
      ? (activeGroup?.tools ?? [])
      : api.tools.map((tool) => ({ tool, action: tool.name }));

  // The group's dependency tree: a tool hangs under the tool it needs first.
  const nodes = view === "group" ? toolTree(activeGroup?.tools ?? []) : [];

  const toggleNode = (name: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const tool = api.tools.find((candidate) => candidate.name === selected);
  const argsText = editedArgs ?? JSON.stringify(defaultArguments(tool?.inputSchema), null, 2);

  const selectTool = (name: string) => {
    setSelected(name);
    setEditedArgs(null);
    setInvokeError("");
    setInvokeResult("");
  };

  /** A user picking a tool by hand: select it, and let the caller know (to start its guided tour). */
  const chooseTool = (name: string) => {
    selectTool(name);
    // Picking a tool is when the room can be told to load its macro: nothing is waiting on the
    // answer, so the load lands here rather than inside the first Run. Best effort, no UI.
    void api.warm(name);
    onSelectTool?.(name);
  };

  const selectGroup = (name: string) => {
    setChosenGroup(name);
    // A group with nothing selected would leave the invoke pane dead, so pick
    // its first action (the groups are always non-empty).
    const first = grouped.find((group) => group.name === name)?.tools.at(0);
    selectTool(first === undefined ? "" : first.tool.name);
    // Picking a group is what moves a user between tools, so the first one of the new group is
    // worth loading while they look at it.
    if (first !== undefined) void api.warm(first.tool.name);
  };

  const invoke = () => {
    if (tool === undefined) return;
    setInvokeError("");
    setInvokeResult("");
    let parsed: unknown = {};
    const text = argsText.trim();
    if (text !== "") {
      try {
        parsed = JSON.parse(text);
      } catch {
        setInvokeError("Arguments are not valid JSON.");
        return;
      }
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      setInvokeError("Arguments must be a JSON object.");
      return;
    }
    const args = parsed as Record<string, unknown>;
    setInvoking(true);
    void api
      .invoke(tool.name, args)
      .then((payload) => setInvokeResult(formatToolResult(payload)))
      .catch((error: unknown) => setInvokeError(messageOf(error)))
      .finally(() => setInvoking(false));
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col md:flex-row", className)}>
      <div className="flex min-h-0 flex-1 flex-col border-b border-border md:max-w-[45%] md:border-b-0 md:border-r">
        <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase">
          <Wrench className="h-3.5 w-3.5" />
          {title}
          <span className="ml-auto normal-case">
            {api.toolsError !== "" ? (
              <span className="text-destructive" title={api.toolsError}>
                {api.toolsError}
              </span>
            ) : (
              `${api.tools.length}`
            )}
          </span>
          {showRefresh ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={api.toolsLoading || !ready || api.toolsHint !== ""}
              onClick={api.refresh}
              title="Refresh the tool list"
            >
              {api.toolsLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
            </Button>
          ) : null}
        </div>

        {view === "group" && grouped.length > 0 ? (
          <div className="px-2 pb-2">
            <GroupSelect
              groups={grouped}
              value={activeGroup?.name ?? ""}
              onChange={(name) => {
                selectGroup(name);
                onGroupChange?.(name);
              }}
            />
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
          {entries.length === 0 ? (
            <div className="px-1 py-2 text-xs text-muted-foreground">
              {/* Why the source has no list comes first: it says something the
                  room's own answer never could. */}
              {api.toolsHint !== "" ? (
                <p>{api.toolsHint}</p>
              ) : api.status === "opening" ? (
                // A room that had scaled to zero answers its websocket only once
                // its pod is up, which can take a while: say so rather than
                // looking like there is nothing to list.
                <>
                  <p className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Room · opening…
                  </p>
                  <p className="mt-1 text-[10px]">
                    {justUpdated === ""
                      ? "This room is starting — this can take a moment."
                      : `This room was rolled onto ${justUpdated} and is starting — this can take a moment.`}
                  </p>
                </>
              ) : (
                <p>
                  {ready ? "No tools reported by the room." : "Connect to list the room's tools."}
                </p>
              )}
            </div>
          ) : view === "group" ? (
            nodes.map((node) => (
              <ToolNode
                key={node.entry.tool.name}
                node={node}
                depth={0}
                selected={selected}
                collapsed={collapsed}
                onSelect={chooseTool}
                onToggle={toggleNode}
              />
            ))
          ) : (
            entries.map((entry) => (
              <button
                key={entry.tool.name}
                type="button"
                title={entry.tool.name}
                onClick={() => chooseTool(entry.tool.name)}
                className={cn(
                  "block w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                  selected === entry.tool.name
                    ? "bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span className="block truncate font-medium">{entry.action}</span>
                {entry.tool.description !== "" ? (
                  <span className="mt-0.5 block line-clamp-2 text-[10px] text-muted-foreground">
                    {entry.tool.description}
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      </div>

      {/* The invoke side is two halves: what to invoke with on top, what came
          back below, each taking half the height whatever the payloads are. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 basis-1/2 flex-col gap-2 border-b border-border p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="block truncate text-xs font-semibold text-foreground">
                {tool === undefined ? "Select a tool" : tool.name}
              </span>
              {tool !== undefined && tool.description !== "" ? (
                <span className="mt-0.5 block line-clamp-2 text-[10px] text-muted-foreground">
                  {tool.description}
                </span>
              ) : null}
            </div>
            <Button
              type="button"
              size="sm"
              disabled={tool === undefined || invoking || !ready}
              onClick={invoke}
              title="Invoke the selected tool"
            >
              {invoking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Invoke
            </Button>
          </div>
          {/* The arguments fill their half: the split is what sets the size now,
              so the box no longer offers to be dragged. */}
          <textarea
            value={argsText}
            onChange={(event) => setEditedArgs(event.target.value)}
            spellCheck={false}
            aria-label="Tool arguments (JSON)"
            className="min-h-0 w-full flex-1 resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-[11px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <div className="flex min-h-0 flex-1 basis-1/2 flex-col gap-2 p-3">
          {invokeError !== "" ? (
            <p className="text-[11px] text-destructive">{invokeError}</p>
          ) : null}
          {invokeResult !== "" ? (
            <pre className="min-h-0 flex-1 overflow-auto rounded bg-muted px-2 py-1.5 font-mono text-[11px] text-foreground">
              {invokeResult}
            </pre>
          ) : invokeError === "" ? (
            <p className="text-[11px] text-muted-foreground">Nothing invoked yet.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * One tool of a group's dependency tree: the tool, a chevron when something depends on it, and its
 * dependents nested below (indented by `depth`). Presentation only — selecting goes through the
 * same `onSelect`, so the invoke pane is unaffected by the shape of the list.
 */
function ToolNode({
  node,
  depth,
  selected,
  collapsed,
  onSelect,
  onToggle,
}: {
  node: NdmspcToolNode;
  depth: number;
  selected: string;
  collapsed: Set<string>;
  onSelect: (name: string) => void;
  onToggle: (name: string) => void;
}) {
  const name = node.entry.tool.name;
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(name);

  return (
    <div>
      <div className="flex items-start gap-0.5" style={{ paddingLeft: depth * 12 }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(name)}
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
          title={name}
          onClick={() => onSelect(name)}
          className={cn(
            "block flex-1 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
            selected === name
              ? "bg-primary/10 text-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <span className="block truncate font-medium">{node.entry.action}</span>
          {node.entry.tool.description !== "" ? (
            <span className="mt-0.5 block line-clamp-2 text-[10px] text-muted-foreground">
              {node.entry.tool.description}
            </span>
          ) : null}
        </button>
      </div>
      {hasChildren && !isCollapsed ? (
        <div>
          {node.children.map((child) => (
            <ToolNode
              key={child.entry.tool.name}
              node={child}
              depth={depth + 1}
              selected={selected}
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

/** Keeps only the wanted groups, in the given order (all of them when unset). */
function orderGroups(all: NdmspcToolGroup[], wanted?: string[]): NdmspcToolGroup[] {
  if (wanted === undefined) return all;
  return wanted
    .map((name) => all.find((group) => group.name === name))
    .filter((group): group is NdmspcToolGroup => group !== undefined);
}
