/**
 * NDMSPC UI — the most bins one import to an NGnTree may make.
 *
 * A shared value, not the Explorer's: it is read off the form a dialog is showing, and it is the dialog
 * that holds its submit because of it (see `NdmspcActionDialog`). A form whose chosen axes would page a
 * tree over more bins than this is not run: the dialog says what the form would make — and, once it is
 * over, what to do about it. A plain client-side value, read off the import tab's own shape (the axes it
 * picked by name, and the one row per axis carrying that axis' bins and its rebin), so nothing outside the
 * dialog has to know it. The dialog lets the user **raise** it for the dialog they are in; nothing is kept.
 */
export const MAX_IMPORT_BINS = 100000;

/** What a form's chosen axes would make, and whether that is over {@link MAX_IMPORT_BINS}. */
export interface NdmspcImportBins {
  /** The product of the chosen axes' bins, each after its rebin. */
  value: number;
  /** The most it may: {@link MAX_IMPORT_BINS}. */
  max: number;
  /** Whether it is over the limit. */
  over: boolean;
  /** What the dialog says about it, over the limit or not. */
  message: string;
}

/** A number read off a field, or the fallback when it is not one. */
function numberOf(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Read what an import form would make under `max` bins — the dialog's own limit, which the user may raise
 * — or null when the form is not an import: the import tab picks its axes by name (`axes`) and carries a
 * row per axis with its bins and rebin (`axesTitles`); a form with no such table is left alone, so the
 * projection tab beside it (an axes table of ranges, not of names) is not measured.
 */
export function importBinsOf(
  values: Record<string, unknown>,
  max: number = MAX_IMPORT_BINS,
): NdmspcImportBins | null {
  const picked = values["axes"];
  const rows = values["axesTitles"];
  if (!Array.isArray(picked) || !Array.isArray(rows)) return null;

  // A limit that is not one is the default: an emptied box must not pass everything.
  const limit = Number.isFinite(max) && max > 0 ? max : MAX_IMPORT_BINS;

  // One row per axis, by the field that names it.
  const byAxis = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const axis = row["axis"];
    if (typeof axis === "string" && axis !== "") byAxis.set(axis, row);
  }

  let value = 0;
  for (const name of picked) {
    if (typeof name !== "string") continue;
    const row = byAxis.get(name);
    const bins = numberOf(row?.["bins"], 0);
    const rebin = Math.max(1, numberOf(row?.["rebin"], 1));
    // A picked axis with no row of its own still counts once: it is picked, and the import will work on it.
    const count = Math.max(1, Math.ceil(bins / rebin));
    value = value === 0 ? count : value * count;
  }

  const over = value > limit;
  const message = over
    ? `This import would make ${value} bins, above the ${limit} allowed. Rebin an axis, choose fewer axes, ` +
      `or raise the limit.`
    : `This import would make ${value} of the ${limit} bins allowed.`;
  return { value, max: limit, over, message };
}
