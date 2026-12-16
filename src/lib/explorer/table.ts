/**
 * NDMSPC UI — a table field (rows of named columns).
 *
 * The sibling of `./levels` and `./lists`: a schema may declare a `format:"table"` array whose value is
 * a list of row objects (`{use: true, min: 0}`), one per axis, with the columns giving each cell's
 * title and type. The operations an editor needs stay pure here, so they can be tested without a DOM.
 *
 * A read-only column (`{readOnly: true}`) is shown but never edited — the row's label, say.
 */

/** One column of a table: the cell's key, its heading, and the widget its values use. */
export interface NdmspcTableColumn {
  /** The row key this column's cells read and write. */
  key: string;
  /** Heading shown in the table's header (defaults to the key). */
  title?: string;
  /** `string`, `number`, `integer` or `boolean` (defaults to `string`). */
  type?: string;
  /** How a text cell is shown: `rootlatex` renders ROOT TLatex (`#eta`, `p_{T}`) as text. */
  format?: string;
  /** The choices a cell offers: a column carrying an `enum` is a dropdown rather than a text input. */
  enum?: string[];
  /**
   * Whether the column's values are a **set**: choosing one that another row holds swaps the two, so the
   * values stay a permutation (`#` on a path's axes).
   */
  unique?: boolean;
  /**
   * Whether changing a cell re-asks the tool for the form: the value decides what the rest derives from
   * (a path's `#` order, which sets the folder and the objects in it).
   */
  refresh?: boolean;
  /** Whether the cell is shown but not editable (a label). */
  readOnly?: boolean;
  /**
   * For a read-only cell, the **row key** whose value is shown on hover instead of the cell's own text
   * (a projection's axis, whose row carries the axis title beside its name).
   */
  hint?: string;
  /** How a numeric cell's text sits: `center` by default, else `left`/`right`. */
  align?: "left" | "center" | "right";
  /** The width class a numeric column's cells share, when the default is not the right size. */
  width?: string;
}

/** Whether a property is a table: `format:"table"` with at least one column. */
export function isTable(property: Record<string, unknown>): boolean {
  return property["format"] === "table" && columnsOf(property).length > 0;
}

/** A property's columns, read defensively (a malformed column yields none). */
export function columnsOf(property: Record<string, unknown>): NdmspcTableColumn[] {
  const columns = property["columns"];
  if (!Array.isArray(columns)) return [];
  const out: NdmspcTableColumn[] = [];
  for (const value of columns) {
    const column = asObject(value);
    if (column === undefined || typeof column["key"] !== "string") continue;
    const align = column["align"];
    out.push({
      key: column["key"],
      ...(typeof column["title"] === "string" ? { title: column["title"] } : {}),
      ...(typeof column["type"] === "string" ? { type: column["type"] } : {}),
      ...(typeof column["format"] === "string" ? { format: column["format"] } : {}),
      ...(Array.isArray(column["enum"])
        ? { enum: column["enum"].filter((one): one is string => typeof one === "string") }
        : {}),
      ...(column["refresh"] === true ? { refresh: true } : {}),
      ...(column["unique"] === true ? { unique: true } : {}),
      ...(column["readOnly"] === true ? { readOnly: true } : {}),
      ...(typeof column["hint"] === "string" ? { hint: column["hint"] } : {}),
      ...(align === "left" || align === "center" || align === "right" ? { align } : {}),
      ...(typeof column["width"] === "string" ? { width: column["width"] } : {}),
    });
  }
  return out;
}

/** The cell type a column's values use. */
export function cellType(column: NdmspcTableColumn): "string" | "number" | "integer" | "boolean" {
  if (column.type === "boolean") return "boolean";
  if (column.type === "number") return "number";
  if (column.type === "integer") return "integer";
  return "string";
}

/** Read a value as rows, falling back to the property's `default` when the value is not an array. */
export function toRows(
  property: Record<string, unknown>,
  value: unknown,
): Record<string, unknown>[] {
  const source = Array.isArray(value) ? value : property["default"];
  if (!Array.isArray(source)) return [];
  const rows: Record<string, unknown>[] = [];
  for (const entry of source) {
    const row = asObject(entry);
    if (row !== undefined) rows.push({ ...row });
  }
  return rows;
}

/** Set one cell, leaving the other columns and rows alone. */
export function setCell(
  rows: Record<string, unknown>[],
  index: number,
  key: string,
  value: unknown,
): Record<string, unknown>[] {
  return rows.map((row, at) => (at === index ? { ...row, [key]: value } : row));
}

/** The empty value a cell of this column starts on: a row the user is about to fill. */
export function blankCell(column: NdmspcTableColumn): unknown {
  switch (cellType(column)) {
    case "boolean":
      return false;
    case "number":
    case "integer":
      return 0;
    default:
      return "";
  }
}

/** A row with every column at its empty value — what "+" adds. */
export function blankRow(columns: NdmspcTableColumn[]): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const column of columns) row[column.key] = blankCell(column);
  return row;
}

/**
 * Append an empty row.
 *
 * The new row is **blank, not copied**: a table like a run's queries wants a second expression, not a
 * duplicate of the first that the user must then clear.
 */
export function appendRow(
  rows: Record<string, unknown>[],
  columns: NdmspcTableColumn[],
): Record<string, unknown>[] {
  return [...rows, blankRow(columns)];
}

/** Drop one row, leaving the others — and their order — alone. */
export function removeRow(
  rows: Record<string, unknown>[],
  index: number,
): Record<string, unknown>[] {
  return rows.filter((_, at) => at !== index);
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
