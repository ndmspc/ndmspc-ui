/**
 * NDMSPC UI — tool grouping.
 *
 * An NDMSPC tool name is its handler key with `/` written as `_` (`ndmspc/ngnt/open` →
 * `ndmspc_ngnt_open`), so the **group** is the part before the *last* `_` and the action is
 * its last segment: the namespace stays part of the group, which is what keeps two tools that
 * end in the same action from different namespaces (`ndmspc_ngnt_open`, `myplugin_ngnt_open`)
 * in groups of their own.
 *
 * The server also publishes the group and the key it belongs to (`_meta["ndmspc.io/group"]`,
 * `["ndmspc.io/action"]`), and those win when present: a tool whose group name itself contains
 * an `_` could not be recovered from the name alone.
 *
 * A tool registered with a single-part key has no group and lands in the ungrouped bucket
 * (which the rules no longer allow, but an older room may still send one).
 *
 * A tool the room keeps to itself (`_meta["ndmspc.io/explorer"]: false`) is left out of every group:
 * it is called on the room's behalf rather than by a person, so it is not offered here. It stays
 * callable — this is the listing, not the tool.
 */
import type { NdmspcMcpTool } from "../mcp";
import type { NdmspcToolEntry, NdmspcToolGroup } from "./types";

/** The separator between a tool's group and its action. */
const SEPARATOR = "_";

/** What the picker calls the tools that have no group prefix. */
export const UNGROUPED_LABEL = "general";

/** Splits a tool name into its group and action (`ndmspc_ngnt_open` → `ndmspc_ngnt`/`open`). */
export function splitToolName(name: string): { group: string; action: string } {
  const at = name.lastIndexOf(SEPARATOR);
  // No separator, a leading one, or a trailing one: the name is not `group_action`.
  if (at <= 0 || at === name.length - 1) return { group: "", action: name };
  return { group: name.slice(0, at), action: name.slice(at + 1) };
}

/**
 * Groups tools by their group, sorted by name with the ungrouped bucket last. Each group keeps the order
 * the tools were listed in: the server returns them in dependency order (`open` before `reshape` before
 * `map` …), so re-sorting here would hide the order the tools have to be used in.
 *
 * The group's **name** (what a session and a combination tree are keyed by) is the key's own group, and
 * its **label** is what the server says to call it — `ndmspc/ngnt` reads as "NGNT explorer".
 */
export function groupTools(tools: NdmspcMcpTool[]): NdmspcToolGroup[] {
  const byGroup = new Map<string, NdmspcToolEntry[]>();
  const labels = new Map<string, string>();
  for (const tool of tools) {
    // A tool the room does not offer a person is not grouped at all: it is called on the room's behalf
    // (a click's drawing action, another action's helper), so listing it would offer work nobody asked
    // for. It stays callable — this is the listing, not the tool.
    if (tool.explorer === false) continue;
    const { group, action } = groupOf(tool);
    const entry: NdmspcToolEntry = { tool, action };
    const entries = byGroup.get(group);
    if (entries === undefined) byGroup.set(group, [entry]);
    else entries.push(entry);
    const label = tool.groupLabel ?? "";
    if (label !== "" && !labels.has(group)) labels.set(group, label);
  }

  return [...byGroup.entries()]
    .map(([name, entries]) => ({
      name,
      label: name === "" ? UNGROUPED_LABEL : (labels.get(name) ?? name),
      tools: entries,
    }))
    .sort(compareGroups);
}

/**
 * A tool's group and action: what the server published when it did, else what its name says. Both come
 * from one source, so a caller never mixes the two.
 */
function groupOf(tool: NdmspcMcpTool): { group: string; action: string } {
  const published = tool.group ?? "";
  if (published === "") return splitToolName(tool.name);
  // The action is the key's last segment (`ndmspc/ngnt/open` → `open`), and the name's when the room
  // published a group but no key.
  const key = tool.action ?? "";
  const at = key.lastIndexOf("/");
  if (key === "") return { group: published, action: splitToolName(tool.name).action };
  return { group: published, action: at < 0 ? key : key.slice(at + 1) };
}

/** Named groups first, alphabetically; the ungrouped bucket last. */
function compareGroups(a: NdmspcToolGroup, b: NdmspcToolGroup): number {
  if (a.name === b.name) return 0;
  if (a.name === "") return 1;
  if (b.name === "") return -1;
  return a.name.localeCompare(b.name);
}
