import { describe, expect, it } from "vitest";

import {
  appendRow,
  blankRow,
  cellType,
  columnsOf,
  isTable,
  removeRow,
  setCell,
  toRows,
} from "./table";

/** A table property as the server declares it: a label column and an editable checkbox. */
const table = {
  type: "array",
  format: "table",
  columns: [
    { key: "axis", title: "Axis", type: "string", readOnly: true },
    { key: "use", title: "Project", type: "boolean" },
    { key: "rebin", title: "rebin", type: "integer" },
  ],
  default: [
    { axis: "0: mass", use: true, rebin: 1 },
    { axis: "1: pt", use: false, rebin: 1 },
  ],
};

describe("knowing a table from other fields", () => {
  it("is a table only with the format and at least one column", () => {
    expect(isTable(table)).toBe(true);
    expect(isTable({ format: "table", columns: [] })).toBe(false);
    expect(isTable({ type: "array", columns: [{ key: "use" }] })).toBe(false);
    expect(isTable({ type: "array", format: "multiselect", items: { enum: ["a"] } })).toBe(false);
  });

  it("reads its columns, dropping a malformed one", () => {
    expect(columnsOf(table).map((column) => column.key)).toEqual(["axis", "use", "rebin"]);
    expect(columnsOf({ columns: [{ title: "no key" }, { key: "use" }] })).toEqual([{ key: "use" }]);
  });

  it("keeps a column's choices, so a cell can be a dropdown", () => {
    const [mode] = columnsOf({
      columns: [{ key: "mode", type: "string", enum: ["minmax", 1, "bin"] }],
    });
    expect(mode.enum).toEqual(["minmax", "bin"]);
    expect(cellType(mode)).toBe("string");
  });

  it("keeps the set and refresh flags a column declares", () => {
    const [order] = columnsOf({
      columns: [{ key: "order", type: "integer", unique: true, refresh: true }],
    });
    expect(order.unique).toBe(true);
    expect(order.refresh).toBe(true);
  });

  it("names each cell's type", () => {
    const [axis, use, rebin] = columnsOf(table);
    expect(cellType(axis)).toBe("string");
    expect(cellType(use)).toBe("boolean");
    expect(cellType(rebin)).toBe("integer");
  });
});

describe("reading and editing a table", () => {
  it("reads the value, falling back to the default", () => {
    expect(toRows(table, undefined)).toEqual(table.default);
    expect(toRows(table, [{ use: true }])).toEqual([{ use: true }]);
    expect(toRows(table, "nonsense")).toEqual(table.default);
  });

  it("sets one cell, leaving the other columns and rows alone", () => {
    const rows = toRows(table, undefined);
    const next = setCell(rows, 1, "use", true);
    expect(next[1]).toEqual({ axis: "1: pt", use: true, rebin: 1 });
    expect(next[0]).toEqual(rows[0]);
  });
});

describe("adding and removing rows", () => {
  const queryTable = {
    type: "array",
    format: "table",
    columns: [
      { key: "query", title: "Query", type: "string" },
      { key: "table", title: "Table", type: "string" },
    ],
    default: [],
  };

  it("starts a new row blank, not copied from the last", () => {
    // A run's second query wants a second expression, not a duplicate the user must clear.
    const columns = columnsOf(queryTable);
    const rows = appendRow([{ query: "up", table: "a" }], columns);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({ query: "", table: "" });
    expect(rows[0]).toEqual({ query: "up", table: "a" });
  });

  it("gives a cell the empty value its type calls for", () => {
    expect(blankRow(columnsOf(table))).toEqual({ axis: "", use: false, rebin: 0 });
  });

  it("drops one row and keeps the others in order", () => {
    const rows = [{ query: "a" }, { query: "b" }, { query: "c" }];
    expect(removeRow(rows, 1)).toEqual([{ query: "a" }, { query: "c" }]);
    expect(rows).toHaveLength(3); // the given rows are not mutated
  });
});
