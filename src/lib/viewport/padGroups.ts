/**
 * NDMSPC UI — per-group pad bookkeeping.
 *
 * A room draws into its pads from several tool groups (`ngnt`, `browser`, …). The viewport keeps each
 * group's drawings apart so that switching to a group shows that group's own objects — cleared and
 * restored, not piled onto the one before. The server keeps the same record (see
 * `NHttpServer::RecordPads`) and hands it to a client that joins.
 *
 * A draw replaces the entry of the same `(pad, label)`: re-drawing a map, or another point of it,
 * updates the tabs it already drew instead of stacking another copy, so a group's list is what it is
 * showing and not its whole history. Order is the order the tabs first appeared.
 */

/** Each tool group's pad envelopes, keyed by the group's name ("" for a frame that names none). */
export type PadGroups = Record<string, unknown[]>;

/** Fold one frame's pads into a group's list, replacing the entry of the same (pad, label). */
export function mergeGroupPads(store: PadGroups, group: string, envelopes: unknown): void {
  let kept = store[group];
  if (kept === undefined) {
    kept = [];
    store[group] = kept;
  }
  const list = Array.isArray(envelopes) ? envelopes : [envelopes];
  for (const envelope of list) {
    if (!isRecord(envelope)) continue;
    const key = envelopeKey(envelope);
    const at = kept.findIndex((one) => isRecord(one) && envelopeKey(one) === key);
    if (at >= 0) kept[at] = envelope;
    else kept.push(envelope);
  }
}

/** The pads a group has drawn, or an empty list when it has drawn nothing yet. */
export function groupPads(store: PadGroups, group: string): unknown[] {
  return store[group] ?? [];
}

/** The identity a pad envelope replaces: the pad it is in, and the tab it names. */
function envelopeKey(envelope: Record<string, unknown>): string {
  return `${stringOf(envelope["pad"])}\n${stringOf(envelope["label"])}`;
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
