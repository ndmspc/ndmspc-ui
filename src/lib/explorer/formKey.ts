/**
 * NDMSPC UI — a form's remount identity.
 *
 * Kept apart from the Inspector (`NdmspcInspector.tsx`) so that file exports only its component, and so
 * the rule is testable on its own (see `formKey.test.ts`).
 */
import { defaultArguments } from "../tools";

/**
 * A form's identity: it is remounted when the server's starting values change, so a form opened before
 * the room's answer arrives still starts from the live values. Typing does not change this key.
 *
 * A widget's **current pick** is not a starting value and is left out: the browser tool publishes the
 * object last clicked as its tree field's `default` (so a reopened room lands on it), and a key carrying
 * that remounted the whole form on every click — throwing away what the user had opened in the tree, so
 * a folder came back in the server's state instead of the one they were looking at. The same holds for
 * any field with a `format`: its value is the room's own pick, not something to rebuild the form for.
 */
export function formKey(schema: Record<string, unknown> | undefined): string {
  const initial = defaultArguments(schema);
  const properties = schema?.["properties"];
  if (typeof properties === "object" && properties !== null) {
    for (const [name, value] of Object.entries(properties as Record<string, unknown>)) {
      if (typeof value !== "object" || value === null) continue;
      const format = (value as Record<string, unknown>)["format"];
      if (typeof format === "string" && format !== "") delete initial[name];
    }
  }
  return JSON.stringify(initial);
}
