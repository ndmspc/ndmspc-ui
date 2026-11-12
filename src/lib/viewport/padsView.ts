/**
 * NDMSPC UI — the "blank pads" signal.
 *
 * Starting a combination — picking its **first step** in the Explorer, or offering to open a file in
 * another tool (a run's "Open in NGNT explorer") — means the step is about to be run, so what the previous
 * combination left on the pads is not what the user is looking at. The view is emptied there (the pads stay
 * in their cells, with nothing in them) while the room's **record** of the drawings is left alone — the
 * Combinations panel materializes a node and shows what it still holds.
 *
 * The pane that picks and the viewport that draws are not in one another's tree, so this is a
 * module-level subscription, small enough to carry the one thing it says: which session's pads go blank.
 */
type Listener = (session: string) => void;

const listeners = new Set<Listener>();

/**
 * Empty the pads of `session` from the view, or — for "" — everything this view remembers, which is what a
 * **new combination** in another tool needs: the pads have to be blank before that tool's group is shown,
 * and its own drawings (from an earlier session of it) must not be replayed when it is.
 *
 * The room's record is left alone either way.
 */
export function clearPadsView(session: string): void {
  for (const listener of listeners) listener(session);
}

/** Watch for a clear; returns the unsubscribe. */
export function onClearPadsView(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
