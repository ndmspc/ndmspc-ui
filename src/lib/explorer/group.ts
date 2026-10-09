/**
 * NDMSPC UI — which tool group the analysis view is about.
 *
 * One rule, in one place: the pane's picker, the tree, the inspector and the pads all have to agree
 * about which group is being shown. A view that guessed for itself is what made work in one group look
 * like nothing happening while another group was pinned.
 */
import { splitToolName } from "../tools";

/**
 * The group of an action key (`ndmspc/ngnt/reshape` → `ndmspc/ngnt`), or "" when the key names none.
 *
 * A node's `action` is the server's **handler key**, whose last `/` separates it from its group — the
 * namespace stays part of the group, so `ndmspc/ngnt` and `myplugin/ngnt` are groups of their own. A tool
 * *name* reaches the client in the registry's own form instead (see `splitToolName`), which is why this
 * falls back to it, with the name's separators written the way the keys spell them; getting this wrong
 * once blanked the tree, because no root's group matched the group being shown.
 */
export function groupOfAction(action: string): string {
  const at = action.lastIndexOf("/");
  if (at > 0) return action.slice(0, at);
  return splitToolName(action).group.replace(/_/g, "/");
}

/** A group as the tools view lists it; only the name matters here. */
export interface GroupName {
  name: string;
}

/**
 * The group to show.
 *
 * The caller's choice wins when it names a group the room declares; otherwise the first group offered.
 * A name the tools do not declare is ignored rather than trusted, so a stale stored choice (from a room
 * whose tools have changed) cannot blank the view.
 */
export function shownGroupOf(
  groups: GroupName[],
  candidates: { explicit?: string | null } = {},
): string {
  const explicit = candidates.explicit;
  if (explicit !== null && explicit !== undefined && groups.some((one) => one.name === explicit)) {
    return explicit;
  }
  return groups.length > 0 ? groups[0].name : "";
}
