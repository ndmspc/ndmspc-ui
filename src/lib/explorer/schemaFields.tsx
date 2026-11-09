/**
 * NDMSPC UI — schema-driven fields.
 *
 * Turns an action's `inputSchema` properties into inputs, so an action can be filled in and run from
 * the Explorer. Ported in spirit from the legacy `app_old/components/forms/SidebarForm.tsx`
 * (`RecursiveTreeFields`), whose ordering of widgets it keeps, and whose compact look it wears: 10px
 * uppercase muted labels, 7-unit borderless controls on a faint wash, tiny ghost icon buttons.
 *
 * The property decides the widget:
 *
 * | shape | widget |
 * | --- | --- |
 * | `format:"tree"` | a tree picker over the property's `nodes` (`../components/NdmspcTree`) |
 * | `format:"table"` | a table: each `column` titles a cell, and the value is a list of row objects (`./table`) |
 * | `array` of `array` | the levels editor (`./levels`) |
 * | `format:"multiselect"`, or an `array` with options (own `enum`, or `items.enum`) | multi-select |
 * | `format:"select"`, or options on anything else | single select |
 * | `boolean` | checkbox |
 * | `array` of scalars | a list editor (`./lists`) |
 * | anything else array/object | a JSON box |
 * | string/number | an input |
 */
import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import NdmspcTree from "../components/NdmspcTree/NdmspcTree";
import { nodesOf } from "../tree/model";
import type { NdmspcTreeBadge, NdmspcTreeNode } from "../tree/model";
import type { NdmspcRenderAction } from "../viewport/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import {
  addItem,
  addLevel,
  freeIndex,
  isLevels,
  LEVELS_UNSET,
  maxItemsFor,
  removeItem,
  removeLevel,
  setItem,
  toBin,
  toLevels,
  withoutTaken,
} from "./levels";
import {
  addItem as addListItem,
  isList,
  itemTypeOf,
  removeItem as removeListItem,
  setItem as setListItem,
  toList,
} from "./lists";
import { rootLatex } from "../text/rootLatex";
import { cn } from "../utils";
import { stepForValue } from "./stepper";
import { cellType, columnsOf, isTable, setCell, toRows } from "./table";
import type { NdmspcTableColumn } from "./table";

/** One property of a tool's input schema. */
type Property = Record<string, unknown>;

export interface SchemaFieldsProps {
  /** The action's `inputSchema` (from `tools/list`). */
  schema: Record<string, unknown> | undefined;
  /** The current arguments. */
  values: Record<string, unknown>;
  /** Called with the next arguments when a field changes. */
  onChange: (next: Record<string, unknown>) => void;
  /**
   * Called with the next arguments when a field marked `refresh` changes: the tool re-derives the rest of
   * the form from them (a path's folder and the objects it holds, say). A plain form ignores it.
   */
  onRefresh?: (next: Record<string, unknown>) => void;
  /** Disable every field (e.g. while the action runs). */
  disabled?: boolean;
  /**
   * Report an action a tree node carries (expanding a folder, drawing an object) to the caller, which
   * carries it out. A plain form ignores it; the Inspector sends it over the room session.
   */
  onAction?: (action: NdmspcRenderAction) => void;
  /**
   * Report the **badge** a tree node carries, which is a different thing from its action: a badge names
   * a step to *open* in another tool (the pane switches to it), not a request to make now. A form with
   * no pane to open it in ignores it.
   */
  onBadge?: (badge: NdmspcTreeBadge) => void;
}

/** The transport's `method` and the node `path` are the panel's to set, not the user's. */
const HIDDEN = new Set(["method", "path"]);

/**
 * Whether a field is the form's to show. A tool may mark a property it *takes* but nobody types — the
 * drill-down `point`, which a click in the mapping sets — with `"hidden": true`, so the form and the
 * arguments it carries stay apart without the panel knowing what such an argument is called.
 */
function isHidden(name: string, property: unknown): boolean {
  if (HIDDEN.has(name)) return true;
  return (
    typeof property === "object" &&
    property !== null &&
    (property as Record<string, unknown>)["hidden"] === true
  );
}

// The legacy form's own recipe: a 10px uppercase muted label, and a control that reads as a wash
// rather than a box.
const LABEL_CLASS = "text-[10px] font-medium tracking-tighter text-muted-foreground uppercase";
const CONTROL_CLASS =
  "h-7 w-full rounded-sm border-none bg-muted/30 px-2 text-[10px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50";
const TRIGGER_CLASS =
  "h-7 w-full rounded-sm border-none bg-muted/30 px-2 text-[10px] shadow-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50";
const TEXTAREA_CLASS =
  "min-h-16 w-full resize-y rounded-sm border-none bg-muted/30 px-2 py-1.5 font-mono text-[10px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50";
const OPTION_CLASS = "text-[10px]";

export default function SchemaFields({
  schema,
  values,
  onChange,
  disabled,
  onAction,
  onBadge,
  onRefresh,
}: SchemaFieldsProps) {
  const properties = propertiesOf(schema);
  const names = Object.keys(properties).filter((name) => !isHidden(name, properties[name]));
  // A schema may say the order its fields read in (`order: [...]`): a JSON object's keys come sorted,
  // which is not what a form wants (the Name above the axes it projects). A field the order does not
  // name keeps its place after the ones it does.
  const order = Array.isArray(schema?.["order"])
    ? (schema["order"] as unknown[]).filter((entry): entry is string => typeof entry === "string")
    : [];
  if (order.length > 0) names.sort((left, right) => rank(left, order) - rank(right, order));
  // A tool may say something about the whole form (the reshape hint lists the axes and their bins).
  const hint = typeof schema?.["hint"] === "string" ? (schema["hint"] as string) : "";

  if (names.length === 0) {
    return <p className="text-[10px] text-muted-foreground">This action takes no arguments.</p>;
  }

  return (
    <div className="space-y-1">
      {hint === "" ? null : (
        <p className="text-[10px] whitespace-pre-line text-muted-foreground">{hint}</p>
      )}
      {names.map((name) => (
        <SchemaField
          key={name}
          name={name}
          property={properties[name]}
          value={values[name]}
          disabled={disabled ?? false}
          values={values}
          onChange={(value) => onChange({ ...values, [name]: value })}
          onAction={onAction}
          onBadge={onBadge}
          onRefresh={onRefresh}
        />
      ))}
    </div>
  );
}

function SchemaField({
  name,
  property,
  value,
  values,
  disabled,
  onChange,
  onAction,
  onBadge,
  onRefresh,
}: {
  name: string;
  property: Property;
  value: unknown;
  /** Every field's value, for the widgets that follow another field (a filtered table). */
  values: Record<string, unknown>;
  disabled: boolean;
  onChange: (value: unknown) => void;
  onAction?: (action: NdmspcRenderAction) => void;
  onBadge?: (badge: NdmspcTreeBadge) => void;
  onRefresh?: (next: Record<string, unknown>) => void;
}) {
  const id = `ndmspc-field-${name}`;
  const type = typeof property["type"] === "string" ? (property["type"] as string) : "string";
  const description =
    typeof property["description"] === "string" ? (property["description"] as string) : "";
  const hint = description === "" ? undefined : description;
  const options = enumOf(property);
  const numeric = type === "number" || type === "integer";
  // `format` is the declared hint; the shape is the fallback when a schema states none. An array with
  // options is a multi-select — the options may sit on the property or on its `items`, and the tool
  // schemas here put them on the items — while options on anything else are a single select.
  const format = typeof property["format"] === "string" ? (property["format"] as string) : "";
  const multi =
    format === "multiselect" || (format !== "select" && type === "array" && options.length > 0);
  const single = format === "select" || (format === "" && type !== "array" && options.length > 0);
  const isTree = format === "tree";
  const table = isTable(property);
  // A list may spell its options out (`axisLabels`) while what a chosen one is **worth** stays the enum's
  // own word — the Axes picker reads "[2] Age: 65 bins" in the list and holds "Age" — and `axisNames` is
  // what a chosen one reads as where the list's text is longer than its name. Both selects use it: a single
  // choice out of an axis list is spelled out the same way as a multiple one.
  const optionWords = multi || single ? listLabels(property, options) : options;
  const chosenWords = multi || single ? listDisplay(property, options) : undefined;

  // A field may ask the tool to re-derive the rest of the form from its new value (the browser's `#` path
  // order, whose answer is where the objects live): the whole next form goes with the change, so the form
  // that comes back carries what was typed beside it.
  const change = (next: unknown) => {
    onChange(next);
    if (property["refresh"] === true) onRefresh?.({ ...values, [name]: next });
  };

  return (
    // The field carries its own name as a tour anchor, so a tour can talk about an argument by name
    // ("put any file name here") without knowing anything about the widget it happens to be.
    <div className="mb-2 space-y-1" data-tour={`field:${name}`}>
      <Label htmlFor={id} className={LABEL_CLASS} title={hint}>
        {/* The key is the argument a tool takes; `title` is what a form calls it. */}
        {typeof property["title"] === "string" ? (property["title"] as string) : name}
      </Label>
      {isTree ? (
        <TreeField
          property={property}
          value={value}
          disabled={disabled}
          onChange={change}
          onAction={onAction}
          onBadge={onBadge}
        />
      ) : table ? (
        <TableField
          name={name}
          property={property}
          value={value}
          values={values}
          disabled={disabled}
          onChange={change}
          onRefresh={onRefresh}
        />
      ) : isLevels(property) ? (
        <LevelsField property={property} value={value} disabled={disabled} onChange={change} />
      ) : multi ? (
        <MultiSelectField
          id={id}
          options={optionWords}
          values={options}
          {...(chosenWords === undefined ? {} : { display: chosenWords })}
          multiple={property["render"] !== "checkbox"}
          value={value}
          disabled={disabled}
          onChange={change}
        />
      ) : single ? (
        <SelectField
          id={id}
          options={optionWords}
          values={options}
          {...(chosenWords === undefined ? {} : { display: chosenWords })}
          value={value}
          disabled={disabled}
          onChange={change}
        />
      ) : type === "boolean" ? (
        <label className="flex items-center gap-2 text-[10px] text-foreground">
          <input
            id={id}
            type="checkbox"
            className="size-3.5 accent-primary"
            checked={value === true}
            disabled={disabled}
            onChange={(event) => change(event.target.checked)}
          />
          {description === "" ? name : description}
        </label>
      ) : property["readOnly"] === true ? (
        // A field the tool fills in and the user only reads — a path the run would use, say: shown as text
        // rather than as an input that looks editable. Its `tone` colours it (a green "7 objects selected",
        // a red "no objects found").
        <span
          className={cn(
            "flex h-7 min-w-0 items-center text-[10px]",
            property["tone"] === "success"
              ? "text-emerald-500"
              : property["tone"] === "danger"
                ? "text-destructive"
                : "text-foreground/90",
          )}
          title={hint}
        >
          <span className="min-w-0 truncate">
            {value === undefined || value === null ? "" : String(value)}
          </span>
        </span>
      ) : isList(property) ? (
        <ListField property={property} value={value} disabled={disabled} onChange={change} />
      ) : type === "array" || type === "object" ? (
        <JsonField id={id} value={value} disabled={disabled} onChange={change} />
      ) : (
        <Input
          id={id}
          type={numeric ? "number" : "text"}
          value={value === undefined || value === null ? "" : String(value)}
          disabled={disabled}
          title={hint}
          className={CONTROL_CLASS}
          onChange={(event) =>
            change(numeric ? numberOrZero(event.target.value) : event.target.value)
          }
        />
      )}
      {description !== "" && type !== "boolean" ? (
        <p className="text-[10px] text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}

/** One choice out of an enum. */
function SelectField({
  id,
  options,
  values,
  display,
  value,
  disabled,
  onChange,
}: {
  /** The control's id, so a form's label points at it; a table cell carries none. */
  id?: string;
  /** What each choice reads as in the list. */
  options: string[];
  /** What each choice is worth, when that differs from what it reads as (an axis' index, say). */
  values?: string[];
  /** What a **chosen** choice reads as, when that differs from the list's text (an axis' name, where
   *  the list spells out its number and bins). */
  display?: string[];
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const selected = value === undefined || value === null || value === "" ? null : String(value);
  const worthOf = (at: number): string => values?.[at] ?? options[at];
  const chosenOf = (at: number): string => display?.[at] ?? options[at];
  return (
    // The pattern this repo's own form select uses (`NdmspcTools/GroupSelect`): a `items` map and a
    // `label` on every option, so base-ui resolves what a value reads as — here the **chosen** word,
    // while the list keeps the fuller text.
    <Select
      items={itemsOf(options, values, display)}
      value={selected}
      disabled={disabled}
      onValueChange={(next: string | null) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger id={id} className={TRIGGER_CLASS}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option, at) => (
          <SelectItem
            key={option}
            value={worthOf(at)}
            label={chosenOf(at)}
            className={OPTION_CLASS}
          >
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Several choices out of an enum: a multi-select dropdown, or a checkbox list when asked for. */
function MultiSelectField({
  id,
  options,
  values,
  display,
  multiple,
  value,
  disabled,
  onChange,
}: {
  id: string;
  /** What each choice reads as in the list. */
  options: string[];
  /**
   * What each choice is **worth**, when that differs from what it reads as — the levels editor shows an
   * axis' name but holds its index. Absent means each option is worth itself.
   */
  values?: string[];
  /** What a **chosen** choice reads as, when that differs from the list's text. */
  display?: string[];
  multiple: boolean;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const selected = Array.isArray(value) ? value.map(String) : [];
  const worthOf = (at: number): string => values?.[at] ?? options[at];
  const chosenOf = (at: number): string => display?.[at] ?? options[at];

  if (!multiple) {
    return (
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((option, at) => (
          <label key={option} className="flex items-center gap-1.5 text-[10px] text-foreground">
            <input
              type="checkbox"
              className="size-3.5 accent-primary"
              checked={selected.includes(worthOf(at))}
              disabled={disabled}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, worthOf(at)]
                    : selected.filter((one) => one !== worthOf(at)),
                )
              }
            />
            {option}
          </label>
        ))}
      </div>
    );
  }

  return (
    <Select
      multiple
      items={itemsOf(options, values, display)}
      value={selected}
      disabled={disabled}
      onValueChange={(next: string[] | null) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger id={id} className={TRIGGER_CLASS}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option, at) => (
          <SelectItem
            key={option}
            value={worthOf(at)}
            label={chosenOf(at)}
            className={OPTION_CLASS}
          >
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A `format:"tree"` field: a collapsible tree whose value is the selected node's `id`. The tree comes
 * from the property's `nodes` — supplied live by the workspace, the way a select's `enum` is. A node
 * may also carry an `action` (draw it) and a `loadAction` (expand it): both are reported through
 * `onAction`, so a browser tree browses in place — click an object to draw it, expand a folder to load
 * its children — while the field's value still names what was picked.
 */
function TreeField({
  property,
  value,
  disabled,
  onChange,
  onAction,
  onBadge,
}: {
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
  onAction?: (action: NdmspcRenderAction) => void;
  onBadge?: (badge: NdmspcTreeBadge) => void;
}) {
  const nodes = nodesOf(property);
  if (nodes.length === 0) {
    return <p className="text-[10px] text-muted-foreground">No tree available.</p>;
  }
  const selected = value === undefined || value === null ? "" : String(value);
  return (
    <div className="rounded-sm border border-border/20 bg-muted/20 p-1.5">
      <NdmspcTree
        nodes={nodes}
        selectedId={selected}
        disabled={disabled}
        onNodeClick={(node: NdmspcTreeNode) => {
          onChange(node.id);
          if (node.action !== undefined) onAction?.(node.action);
        }}
        onBadgeClick={onBadge}
        onToggle={(node: NdmspcTreeNode, open: boolean) => {
          if (open && node.children === undefined && node.loadAction !== undefined) {
            onAction?.(node.loadAction);
          }
        }}
      />
    </div>
  );
}

/**
 * A `format:"table"` field: a header of column titles and one line per entry, each column the widget its
 * type names. The value is the list of row objects. A read-only column is the line's label (it takes the
 * free space, so the options sit to its right), a boolean column is a checkbox, and a number or string is
 * an inline control. The header sizes each cell like the line's own, so the columns line up.
 */
/** The cells a row turns off (a `disabled` list beside its values), so a form greys what cannot be set. */
function rowDisabled(row: Record<string, unknown>, columnKey: string): boolean {
  const off = row["disabled"];
  return Array.isArray(off) && off.includes(columnKey);
}

function TableField({
  name,
  property,
  value,
  values,
  disabled,
  onChange,
  onRefresh,
}: {
  /** The field's own key, so each column can carry an anchor of its own (`field:axes:bins`). */
  name: string;
  property: Property;
  value: unknown;
  /** Every field's value: a table may follow another one (see `filterBy`). */
  values: Record<string, unknown>;
  disabled: boolean;
  onChange: (value: unknown) => void;
  /** A cell in a column marked `refresh` re-asks the tool for the form (see `SchemaFieldsProps`). */
  onRefresh?: (next: Record<string, unknown>) => void;
}) {
  const columns = columnsOf(property);
  // The rows kept are the ones a table that follows another field shows; a row that is hidden keeps its
  // place in the value, so editing a visible cell still edits the row it belongs to.
  const all = toRows(property, value);
  const shown = all
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => rowShown(row, property, values));
  if (shown.length === 0) {
    return <p className="text-[10px] text-muted-foreground">No rows.</p>;
  }
  return (
    // `text-[10px]` on the table itself: a cell that carries no size of its own (a read-only word, say)
    // then reads like the selects and multi-selects beside it rather than like the dialog around it.
    <div className="overflow-hidden rounded-sm border border-border/20 bg-muted/10 text-[10px]">
      {/* Laid out by column, not by row: a column is one element — its heading over its cells — so it
          can be sized as a whole and pointed at as a whole (a tour's `field:axes:bins`). */}
      <div className="flex items-stretch gap-x-3 overflow-x-auto px-2">
        {columns.map((column) => (
          <div
            key={column.key}
            data-tour={`field:${name}:${column.key}`}
            className={`flex flex-col ${columnWidth(column)}`}
          >
            <div className="border-b border-border/20 py-1">
              <TableHeader column={column} />
            </div>
            {shown.map(({ row, index }, at) => (
              <div
                key={index}
                className={`py-1 ${at < shown.length - 1 ? "border-b border-border/10" : ""}`}
              >
                <TableCell
                  column={column}
                  value={row[column.key]}
                  // A read-only cell may say more on hover than it shows (an axis' title beside its name).
                  hint={column.hint === undefined ? undefined : row[column.hint]}
                  // A row may turn a cell off — the room knows things the form cannot (an axis ROOT will
                  // not rebin, say) — and it says so with a `disabled` list beside the row's values.
                  disabled={disabled || rowDisabled(row, column.key)}
                  onChange={(next) => {
                    let rowsNext = setCell(all, index, column.key, next);
                    // A column whose values are a **set** swaps with the row that held the chosen value: on a
                    // path's `#`, picking 1 from an axis on 2 moves the other axis to 2 instead of tying.
                    if (column.unique === true) {
                      const previous = row[column.key];
                      const held = all.findIndex(
                        (other, at) => at !== index && String(other[column.key]) === String(next),
                      );
                      if (held >= 0) rowsNext = setCell(rowsNext, held, column.key, previous);
                    }
                    onChange(rowsNext);
                    // A column may say its value decides the rest of the form (`#`, ordering a path).
                    if (column.refresh === true) onRefresh?.({ ...values, [name]: rowsNext });
                  }}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Whether a table shows a row: it may follow another field (`filterBy`), showing only the rows whose
 * `filterKey` cell that field names — the import's titles table lists the axes picked above it. A field
 * that is absent, or that names nothing, shows every row.
 */
function rowShown(
  row: Record<string, unknown>,
  property: Property,
  values: Record<string, unknown>,
): boolean {
  const by = property["filterBy"];
  const key = property["filterKey"];
  if (typeof by !== "string" || typeof key !== "string") return true;
  const chosen = values[by];
  if (!Array.isArray(chosen) || chosen.length === 0) return true;
  return chosen.map(String).includes(String(row[key] ?? ""));
}

/** How wide a column is: a number as wide as its control (or what the column asks for, a small index
 *  naming its own `w-8`), the read-only name as wide as the space that is left, and the rest as wide as
 *  their widgets. */
function columnWidth(column: NdmspcTableColumn): string {
  const type = cellType(column);
  if (type === "boolean") return "w-4 shrink-0";
  if (type === "number" || type === "integer") return `${column.width ?? "w-24"} shrink-0`;
  if (column.readOnly === true) return "min-w-0 flex-1";
  return "min-w-24 shrink-0";
}

/** How a numeric column's text sits: what the column asks for, else centred. Anything else reads left. */
function columnAlign(column: NdmspcTableColumn): string {
  const type = cellType(column);
  if (type !== "number" && type !== "integer") return "text-left";
  return column.align === "left"
    ? "text-left"
    : column.align === "right"
      ? "text-right"
      : "text-center";
}

/** The same alignment as a flex justification, for a read-only cell — whose content is a box, not text. */
function cellJustify(column: NdmspcTableColumn): string {
  const type = cellType(column);
  if (type !== "number" && type !== "integer") return "justify-start";
  return column.align === "left"
    ? "justify-start"
    : column.align === "right"
      ? "justify-end"
      : "justify-center";
}

/** A column's heading. A boolean column's is blank — the checkbox carries its own title. */
function TableHeader({ column }: { column: NdmspcTableColumn }) {
  if (cellType(column) === "boolean") {
    return <span className="block text-[10px]">&nbsp;</span>;
  }
  return (
    <span
      className={`block truncate text-[10px] font-medium text-muted-foreground ${columnAlign(column)}`}
    >
      {column.title ?? column.key}
    </span>
  );
}

/** One cell of a table line: the widget its column's type names; a read-only column is the label. */
function TableCell({
  column,
  value,
  hint,
  disabled,
  onChange,
}: {
  column: NdmspcTableColumn;
  value: unknown;
  /** What the cell's tooltip says when it differs from its text (see `column.hint`). */
  hint?: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const type = cellType(column);
  const text = value === undefined || value === null ? "" : String(value);
  const title = column.title ?? column.key;
  const tooltip = hint === undefined || hint === null || hint === "" ? text : String(hint);

  if (column.readOnly === true) {
    const shown = column.format === "rootlatex" ? rootLatex(text) : text;
    // Every cell is as tall as a control (`h-6`), so the rows of one column line up with the rows of
    // the next — a read-only value that were only as tall as its text would drift out of the table.
    if (type === "number" || type === "integer") {
      return (
        <span
          className={`flex h-6 items-center text-[10px] tabular-nums text-foreground/90 ${cellJustify(column)}`}
          title={tooltip}
        >
          {shown}
        </span>
      );
    }
    return (
      <span
        className="flex h-6 min-w-0 items-center text-[10px] text-foreground/90"
        title={tooltip}
      >
        <span className="min-w-0 truncate">{shown}</span>
      </span>
    );
  }
  // A column may offer its cells a fixed set of choices (`enum`): the cell is then a dropdown, so a value
  // the tool would not take cannot be typed in (a path mode, say, that would otherwise fall back silently).
  if (column.enum !== undefined && column.enum.length > 0) {
    return (
      <SelectField options={column.enum} value={value} disabled={disabled} onChange={onChange} />
    );
  }
  if (type === "boolean") {
    return (
      <span className="flex h-6 items-center">
        <input
          type="checkbox"
          aria-label={title}
          title={title}
          className="size-3.5 shrink-0 accent-primary"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      </span>
    );
  }
  if (type === "number" || type === "integer") {
    return (
      <Input
        type="number"
        value={text}
        step={stepForValue(value)}
        disabled={disabled}
        aria-label={title}
        className={`h-6 w-full rounded-sm border-none bg-muted/40 px-1.5 text-[10px] ${columnAlign(column)} outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50`}
        onChange={(event) => onChange(numberOrZero(event.target.value))}
      />
    );
  }
  return (
    <Input
      type="text"
      value={text}
      disabled={disabled}
      aria-label={title}
      className="h-6 w-full rounded-sm border-none bg-muted/40 px-1.5 text-[10px] outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * The levels editor: one row per level (a navigator level, or a projection), its axes picked from the
 * object's own. The shape is the legacy `ArrayOfArraysField` — a row per level, a bin removable while the
 * level holds more than one, a `+` to add one up to the level's bound, a `+` in the header for another
 * level — with the tool's own words for the two headings (`groupLabel` / `itemLabel`).
 *
 * When the property **names its axes** (`axisLabels`), a switch beside the heading chooses how a row is
 * built: **Multi** (one multi-select of the axes — where it starts), **Names** (one select an axis) or
 * **IDs** (the numbers). The value is the row's axis indices either way, so the three are interchangeable
 * and nothing downstream knows which one was used.
 */
type LevelsView = "multi" | "names" | "ids";

function LevelsField({
  property,
  value,
  disabled,
  onChange,
}: {
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const levels = toLevels(value);
  const maxItems = maxItemsFor(property);
  const labels = axisLabelsOf(property);
  const names = axisNamesOf(property);
  const groupLabel = wordOf(property, "groupLabel", "Levels");
  const itemLabel = wordOf(property, "itemLabel", "Level");
  /** Whether an axis may stand in **one** row only: a navigator's may not (each axis is one level's),
   *  a projection's may (the same axis is legible in several). */
  const unique = property["unique"] === true;
  const [view, setView] = useState<LevelsView>("multi");
  /** What each option is worth (its index), and what a chosen one reads as (the axis' own name, where the
   *  list spells out its number and its bins). */
  const worths = labels.map((_, at) => String(at));
  const words = names.length > 0 ? names : undefined;

  /** The rows with one of them replaced (the Multi select picks a set; the other rows keep their place). */
  const withRow = (level: number, items: number[]): number[][] =>
    levels.map((row, at) => (at === level ? items : row));

  /** Rows changed, with the axes taken off the others where the tool says the axes are unique. */
  const keepUnique = (rows: number[][], level: number, taken: number[]): number[][] =>
    unique ? withoutTaken(rows, level, taken) : rows;

  /** Set one bin of a row (the Names and IDs views). */
  const setBin = (level: number, index: number, next: unknown): void =>
    onChange(keepUnique(setItem(levels, level, index, next), level, [toBin(next)]));

  /** Another row: on the first index nothing holds yet where the axes are unique, and **nothing chosen**
   *  otherwise (a projection row the user fills in — no axis is picked on their behalf). */
  const addRow = (): void => onChange(addLevel(levels, unique ? freeIndex(levels) : LEVELS_UNSET));

  // Where the axes are unique, a row each, the levels are **done** once every axis has a place (what a
  // navigator needs: all of them represented, none twice). The form says so rather than leaving it to be
  // counted — and says how far along it is until then.
  const total = labels.length;
  const placed = new Set<number>();
  for (const row of levels) {
    for (const one of row) if (one >= 0 && one < total) placed.add(one);
  }
  const complete = unique && total > 0 && placed.size === total;

  return (
    <div className="space-y-1 rounded-sm border border-border/20 bg-muted/20 p-1.5">
      <div className="flex items-center gap-1">
        <span className={LABEL_CLASS}>{groupLabel}</span>
        {/* What a row is, when the axes are named: picked from one list, one at a time, or by number. */}
        {labels.length === 0 ? null : (
          <div
            className="flex items-center gap-0.5"
            role="group"
            aria-label={`How each ${itemLabel} is built`}
          >
            {(["multi", "names", "ids"] as const).map((one) => (
              <button
                key={one}
                type="button"
                disabled={disabled}
                aria-pressed={view === one}
                onClick={() => setView(one)}
                className={cn(
                  "rounded-sm px-1.5 py-0.5 text-[9px] font-medium tracking-wide uppercase transition-colors disabled:opacity-50",
                  view === one
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted/50",
                )}
              >
                {one === "multi" ? "Multi" : one === "names" ? "Names" : "IDs"}
              </button>
            ))}
          </div>
        )}
        {unique && total > 0 ? (
          <span
            data-tour="field:levels:complete"
            className={cn(
              "ml-1 truncate text-[9px] font-medium",
              complete ? "text-primary" : "text-muted-foreground",
            )}
          >
            {complete ? `All ${total} axes used` : `${placed.size} / ${total} axes`}
          </span>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto text-muted-foreground"
          disabled={disabled}
          title={`Add a ${itemLabel.toLowerCase()}`}
          onClick={addRow}
        >
          <Plus className="h-3 w-3" />
        </Button>
      </div>

      {levels.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">{`No ${groupLabel.toLowerCase()} defined in current state.`}</p>
      ) : null}

      {levels.map((items, level) => {
        // A row the user has not chosen anything for yet (a new projection, say): nothing of it names an
        // axis, so it is marked rather than quietly sent as no projection at all.
        const unset = labels.length > 0 && !items.some((one) => one >= 0 && one < labels.length);
        return (
          <div
            key={level}
            className="flex items-center gap-1 rounded-sm border border-border/30 bg-background/50 px-1.5 py-1"
          >
            <span className="min-w-max text-[9px] font-bold text-muted-foreground">
              {`${itemLabel} ${level + 1}:`}
            </span>
            {unset ? (
              <span
                title={`Choose an axis for this ${itemLabel.toLowerCase()}`}
                data-tour="field:levels:unset"
                className="flex shrink-0 items-center"
              >
                <X className="h-3 w-3 text-destructive" />
              </span>
            ) : null}
            {labels.length > 0 && view === "multi" ? (
              <MultiSelectField
                id={`ndmspc-levels-${level}`}
                options={labels}
                // The rows read by axis name and hold its index: what each option is worth is its place,
                // and a chosen one is said short (the list spells out its number and bins).
                values={worths}
                {...(words === undefined ? {} : { display: words })}
                multiple
                // Nothing chosen shows as nothing selected: the not-chosen marker is no option of the list.
                value={items.filter((one) => one >= 0).map(String)}
                disabled={disabled}
                // The axes keep the order the list shows them, and a pick past the bound is dropped rather
                // than silently making a projection of more axes than an object can project onto. Unique
                // axes are taken off the other rows — a row may not hold one another already has.
                onChange={(picked) => {
                  const chosen = (Array.isArray(picked) ? picked.map(String) : [])
                    .map((one) => toBin(one))
                    .sort((left, right) => left - right)
                    .slice(0, maxItems);
                  onChange(keepUnique(withRow(level, chosen), level, chosen));
                }}
              />
            ) : (
              items.map((item, index) => (
                <span key={index} className="flex items-center gap-0.5">
                  {labels.length > 0 && view === "names" ? (
                    <Select
                      items={itemsOf(labels, worths, words)}
                      value={String(item)}
                      disabled={disabled}
                      onValueChange={(next: string | null) => {
                        if (next !== null) setBin(level, index, next);
                      }}
                    >
                      <SelectTrigger
                        aria-label={`${itemLabel} ${level + 1} axis`}
                        className="h-5 w-44 rounded border border-border/50 bg-muted/50 px-1 text-[9px] shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {labels.map((label, at) => (
                          <SelectItem
                            key={label}
                            value={String(at)}
                            label={words?.[at] ?? label}
                            className={OPTION_CLASS}
                          >
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type="number"
                      // The not-chosen marker reads as an empty box, not as a number.
                      value={item === LEVELS_UNSET ? "" : String(item)}
                      disabled={disabled}
                      className="h-5 w-12 rounded border border-border/50 bg-muted/50 px-1 text-[9px]"
                      onChange={(event) => setBin(level, index, event.target.value)}
                    />
                  )}
                  {items.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground"
                      disabled={disabled}
                      title="Remove this bin"
                      onClick={() => onChange(removeItem(levels, level, index))}
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </Button>
                  ) : null}
                </span>
              ))
            )}
            {items.length < maxItems && !(labels.length > 0 && view === "multi") ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground"
                disabled={disabled}
                title={`Add a bin to this ${itemLabel.toLowerCase()}`}
                onClick={() =>
                  onChange(
                    addItem(levels, level, maxItems, unique ? freeIndex(levels) : LEVELS_UNSET),
                  )
                }
              >
                <Plus className="h-2.5 w-2.5" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="ml-auto text-muted-foreground"
              disabled={disabled}
              title={`Remove ${itemLabel.toLowerCase()} ${level + 1}`}
              onClick={() => onChange(removeLevel(levels, level))}
            >
              <Trash2 className="h-2.5 w-2.5" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/** What a levels property calls its group or one of its rows (`groupLabel` / `itemLabel`), or the default. */
function wordOf(property: Property, key: string, fallback: string): string {
  const word = property[key];
  return typeof word === "string" && word !== "" ? word : fallback;
}

/** The names a levels editor shows for the numbers it holds, when its property names them
 *  (`axisLabels`, one per axis, index-aligned): a row then reads "Category: 568 bins" rather than "0". */
function axisLabelsOf(property: Property): string[] {
  const labels = property["axisLabels"];
  if (!Array.isArray(labels)) return [];
  return labels.filter((one): one is string => typeof one === "string");
}

/** What a **chosen** axis reads as (`axisNames`, aligned with `axisLabels`) — its own name, where the list
 *  spells out its number and bins. Empty means a chosen one is said the way the list says it. */
function axisNamesOf(property: Property): string[] {
  const names = property["axisNames"];
  if (!Array.isArray(names)) return [];
  return names.filter((one): one is string => typeof one === "string");
}

/** What a list's options read as: the property's own wording (`axisLabels`, aligned with the enum), or the
 *  enum's words where it gives none. */
function listLabels(property: Property, options: string[]): string[] {
  const labels = axisLabelsOf(property);
  return labels.length === options.length ? labels : options;
}

/** What a **chosen** option reads as (`axisNames`, aligned with the enum), or undefined for the option's
 *  own word. */
function listDisplay(property: Property, options: string[]): string[] | undefined {
  const names = axisNamesOf(property);
  return names.length === options.length ? names : undefined;
}

/** A list of scalars — a `point`, a list of names — with an input per entry and add/remove. */
function ListField({
  property,
  value,
  disabled,
  onChange,
}: {
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const type = itemTypeOf(property);
  const list = toList(value, type);

  return (
    <div className="space-y-1">
      {list.map((item, index) => (
        <span key={index} className="flex items-center gap-1">
          <Input
            type={type === "string" ? "text" : "number"}
            value={String(item)}
            disabled={disabled}
            className={CONTROL_CLASS}
            onChange={(event) => onChange(setListItem(list, index, event.target.value, type))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="shrink-0 text-muted-foreground"
            disabled={disabled}
            title="Remove this entry"
            onClick={() => onChange(removeListItem(list, index))}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </span>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="text-muted-foreground"
        disabled={disabled}
        title="Add an entry"
        onClick={() => onChange(addListItem(list, type))}
      >
        <Plus className="h-3 w-3" />
        Add
      </Button>
    </div>
  );
}

/** An array/object property as an editable JSON box that only propagates valid JSON. */
function JsonField({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  // Seeded once: the form is keyed per action and remounted after a run, so the box is not fought
  // by a re-serialized value while it is being typed in.
  const [text, setText] = useState(() => stringify(value));
  const [error, setError] = useState("");

  const handle = (next: string) => {
    setText(next);
    const parsed = parseJson(next);
    if (!parsed.ok) {
      setError("Not valid JSON");
      return;
    }
    setError("");
    onChange(parsed.value);
  };

  return (
    <>
      <textarea
        id={id}
        value={text}
        disabled={disabled}
        spellCheck={false}
        onChange={(event) => handle(event.target.value)}
        className={TEXTAREA_CLASS}
      />
      {error !== "" ? <p className="text-[10px] text-destructive">{error}</p> : null}
    </>
  );
}

/** Where a field sits in a schema's `order`: listed ones by their place, the rest after them. */
function rank(name: string, order: string[]): number {
  const index = order.indexOf(name);
  return index === -1 ? order.length : index;
}

/** A schema's properties, read defensively (an absent or malformed schema yields none). */
function propertiesOf(schema: Record<string, unknown> | undefined): Record<string, Property> {
  const properties = schema?.["properties"];
  if (typeof properties !== "object" || properties === null || Array.isArray(properties)) return {};
  const out: Record<string, Property> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      out[key] = value as Property;
    }
  }
  return out;
}

/**
 * A property's options, wherever the schema keeps them: its own `enum`, the `enum` of its `items`, or
 * — as the legacy form did — the `default` when that is a list.
 */
function enumOf(property: Property): string[] {
  const own = property["enum"];
  if (Array.isArray(own)) return stringsOf(own);
  const items = asObject(property["items"]);
  if (items !== undefined && Array.isArray(items["enum"]))
    return stringsOf(items["enum"] as unknown[]);
  const fallback = property["default"];
  if (Array.isArray(fallback)) return stringsOf(fallback);
  return [];
}

/** base-ui's `Select` maps a value to its label through `items`: what each option is worth, and what a
 *  chosen one reads as (the list may spell an option out where a chosen one is said short). */
function itemsOf(options: string[], values?: string[], display?: string[]): Record<string, string> {
  return Object.fromEntries(
    options.map((option, at) => [values?.[at] ?? option, display?.[at] ?? option]),
  );
}

function stringsOf(values: unknown[]): string[] {
  return values.filter((value): value is string => typeof value === "string");
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value ?? null, null, 2);
  } catch {
    return "null";
  }
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function numberOrZero(text: string): number {
  if (text.trim() === "") return 0;
  const value = Number(text);
  return Number.isFinite(value) ? value : 0;
}
