/**
 * NDMSPC UI — tool grouping.
 *
 * An NDMSPC tool name is its handler key with `/` written as `_` (`ngnt/open` →
 * `ngnt_open`), so the group is the part before the first `_` and the action is
 * the rest. Tools registered without a group key (`form`, `health`) have no
 * prefix and land in the ungrouped bucket.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcToolEntry, NdmspcToolGroup } from "./types";

/** The separator between a tool's group and its action. */
const SEPARATOR = "_";

/** What the picker calls the tools that have no group prefix. */
export const UNGROUPED_LABEL = "general";

/** Splits a tool name into its group and action (`ngnt_open` → `ngnt`/`open`). */
export function splitToolName(name: string): { group: string; action: string } {
  const at = name.indexOf(SEPARATOR);
  // No separator, a leading one, or a trailing one: the name is not `group_action`.
  if (at <= 0 || at === name.length - 1) return { group: "", action: name };
  return { group: name.slice(0, at), action: name.slice(at + 1) };
}

/**
 * Groups tools by name prefix, groups sorted by name with the ungrouped bucket
 * last. Each group keeps the order the tools were listed in: the server returns
 * them in dependency order (`open` before `reshape` before `map` …), so re-sorting
 * here would hide the order the tools have to be used in.
 */
export function groupTools(tools: NdmspcMcpTool[]): NdmspcToolGroup[] {
  const byGroup = new Map<string, NdmspcToolEntry[]>();
  for (const tool of tools) {
    const { group, action } = splitToolName(tool.name);
    const entry: NdmspcToolEntry = { tool, action };
    const entries = byGroup.get(group);
    if (entries === undefined) byGroup.set(group, [entry]);
    else entries.push(entry);
  }

  return [...byGroup.entries()]
    .map(([name, entries]) => ({
      name,
      label: name === "" ? UNGROUPED_LABEL : name,
      tools: entries,
    }))
    .sort(compareGroups);
}

/** Named groups first, alphabetically; the ungrouped bucket last. */
function compareGroups(a: NdmspcToolGroup, b: NdmspcToolGroup): number {
  if (a.name === b.name) return 0;
  if (a.name === "") return 1;
  if (b.name === "") return -1;
  return a.name.localeCompare(b.name);
}
