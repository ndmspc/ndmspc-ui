/**
 * NDMSPC UI — the box a view's dialogs belong in.
 *
 * A tool's dialog (a form, a projection's choices) belongs over the panes it is about — the Explorer
 * and the pads — rather than over the whole window: that is the area the view works in, what a wait
 * covers, and what sits inside whatever chrome the view keeps around it. So a work area provides the
 * element it renders, and a dialog opened within it portals into that element instead of the document
 * body (see `NdmspcActionDialog`).
 *
 * `null` — no work area above — is the window, which is what a dialog mounted outside the panes gets.
 */
import { createContext, useContext } from "react";

/** The element a dialog opened inside this subtree should render in, or `null` for the window. */
export const WorkAreaContext = createContext<HTMLElement | null>(null);

/** The work area this component sits in, or `null` when there is none. */
export function useWorkArea(): HTMLElement | null {
  return useContext(WorkAreaContext);
}
