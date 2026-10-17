/**
 * NDMSPC UI — the form a dialog is showing, for a tour card that waits on it.
 *
 * A card can require something of the form it points into — "pick these four axes" — and then hold its
 * **Next** until it is so. The values live in the dialog, which publishes them here while it is up; a card
 * subscribes, so the button un-greys the moment the right boxes are ticked, with no round-trip and nothing
 * to ask the room.
 *
 * The requirement is declared by the tour, not known by the client: a step carries `needs`, and this reads
 * it against the values as they stand.
 */

/** What a step requires of the form: the field, and the values it has to name — exactly those. */
export interface NdmspcTourNeeds {
  /** The form field to read (a schema key: `axes`, `parameters`, …). */
  field: string;
  /**
   * What that field must name, as a **set**: every one of these, and nothing else. The order does not
   * matter (a picker's order is its own), and a field that is not an array of strings never matches.
   */
  equals: string[];
}

/** The form a dialog is showing, as it stands; `{}` while none is up. */
let values: Record<string, unknown> = {};
const listeners = new Set<() => void>();

/** Publishes the form a dialog is showing (or `null` when it closes). */
export function setTourFormValues(next: Record<string, unknown> | null): void {
  values = next ?? {};
  for (const listener of listeners) listener();
}

/** The form as it stands; stable in between publications, so a subscription re-renders only on a change. */
export function getTourFormValues(): Record<string, unknown> {
  return values;
}

/** Subscribes to the form's changes. */
export function subscribeTourForm(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Whether a step's requirement holds for the form as it stands — with **no** requirement holding for any
 * form (a card that asks nothing of it is never held back).
 */
export function needsMet(
  needs: NdmspcTourNeeds | undefined,
  form: Record<string, unknown>,
): boolean {
  if (needs === undefined) return true;
  const picked = form[needs.field];
  if (!Array.isArray(picked)) return false;
  const names = picked.filter((one): one is string => typeof one === "string");
  if (names.length !== needs.equals.length) return false;
  const wanted = new Set(needs.equals);
  return names.every((name) => wanted.has(name));
}

/** Reads a step's `needs` off a declared step, or undefined when it asks nothing of the form. */
export function needsOf(value: unknown): NdmspcTourNeeds | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const field = record["field"];
  const equals = record["equals"];
  if (typeof field !== "string" || field === "" || !Array.isArray(equals)) return undefined;
  const wanted = equals.filter((one): one is string => typeof one === "string");
  if (wanted.length === 0) return undefined;
  return { field, equals: wanted };
}
