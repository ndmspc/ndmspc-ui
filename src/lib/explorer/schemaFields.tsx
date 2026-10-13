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
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import NdmspcTree from "../components/NdmspcTree/NdmspcTree";
import { nodesOf } from "../tree/model";
import type { NdmspcTreeNode } from "../tree/model";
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
  isLevels,
  maxItemsFor,
  removeItem,
  removeLevel,
  setItem,
  toLevels,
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
  /** Disable every field (e.g. while the action runs). */
  disabled?: boolean;
  /**
   * Report an action a tree node carries (expanding a folder, drawing an object) to the caller, which
   * carries it out. A plain form ignores it; the Inspector sends it over the room session.
   */
  onAction?: (action: NdmspcRenderAction) => void;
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
          onChange={(value) => onChange({ ...values, [name]: value })}
          onAction={onAction}
        />
      ))}
    </div>
  );
}

function SchemaField({
  name,
  property,
  value,
  disabled,
  onChange,
  onAction,
}: {
  name: string;
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
  onAction?: (action: NdmspcRenderAction) => void;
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
          onChange={onChange}
          onAction={onAction}
        />
      ) : table ? (
        <TableField
          name={name}
          property={property}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      ) : isLevels(property) ? (
        <LevelsField property={property} value={value} disabled={disabled} onChange={onChange} />
      ) : multi ? (
        <MultiSelectField
          id={id}
          options={options}
          multiple={property["render"] !== "checkbox"}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      ) : single ? (
        <SelectField
          id={id}
          options={options}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      ) : type === "boolean" ? (
        <label className="flex items-center gap-2 text-[10px] text-foreground">
          <input
            id={id}
            type="checkbox"
            className="size-3.5 accent-primary"
            checked={value === true}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
          />
          {description === "" ? name : description}
        </label>
      ) : isList(property) ? (
        <ListField property={property} value={value} disabled={disabled} onChange={onChange} />
      ) : type === "array" || type === "object" ? (
        <JsonField id={id} value={value} disabled={disabled} onChange={onChange} />
      ) : (
        <Input
          id={id}
          type={numeric ? "number" : "text"}
          value={value === undefined || value === null ? "" : String(value)}
          disabled={disabled}
          title={hint}
          className={CONTROL_CLASS}
          onChange={(event) =>
            onChange(numeric ? numberOrZero(event.target.value) : event.target.value)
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
  value,
  disabled,
  onChange,
}: {
  id: string;
  options: string[];
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const selected = value === undefined || value === null || value === "" ? null : String(value);
  return (
    // The pattern this repo's own form select uses (`NdmspcTools/GroupSelect`): no `items` map, and a
    // `label` on every option, so base-ui resolves what a value reads as.
    <Select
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
        {options.map((option) => (
          <SelectItem key={option} value={option} label={option} className={OPTION_CLASS}>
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
  multiple,
  value,
  disabled,
  onChange,
}: {
  id: string;
  options: string[];
  multiple: boolean;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const selected = Array.isArray(value) ? value.map(String) : [];

  if (!multiple) {
    return (
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((option) => (
          <label key={option} className="flex items-center gap-1.5 text-[10px] text-foreground">
            <input
              type="checkbox"
              className="size-3.5 accent-primary"
              checked={selected.includes(option)}
              disabled={disabled}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, option]
                    : selected.filter((one) => one !== option),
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
      items={itemsOf(options)}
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
        {options.map((option) => (
          <SelectItem key={option} value={option} label={option} className={OPTION_CLASS}>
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
}: {
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
  onAction?: (action: NdmspcRenderAction) => void;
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
  disabled,
  onChange,
}: {
  /** The field's own key, so each column can carry an anchor of its own (`field:axes:bins`). */
  name: string;
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const columns = columnsOf(property);
  const rows = toRows(property, value);
  if (rows.length === 0) {
    return <p className="text-[10px] text-muted-foreground">No rows.</p>;
  }
  return (
    <div className="overflow-hidden rounded-sm border border-border/20 bg-muted/10">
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
            {rows.map((row, index) => (
              <div
                key={index}
                className={`py-1 ${index < rows.length - 1 ? "border-b border-border/10" : ""}`}
              >
                <TableCell
                  column={column}
                  value={row[column.key]}
                  // A read-only cell may say more on hover than it shows (an axis' title beside its name).
                  hint={column.hint === undefined ? undefined : row[column.hint]}
                  // A row may turn a cell off — the room knows things the form cannot (an axis ROOT will
                  // not rebin, say) — and it says so with a `disabled` list beside the row's values.
                  disabled={disabled || rowDisabled(row, column.key)}
                  onChange={(next) => onChange(setCell(rows, index, column.key, next))}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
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
      <span className="flex h-6 min-w-0 items-center text-foreground/90" title={tooltip}>
        <span className="min-w-0 truncate">{shown}</span>
      </span>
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
 * The levels editor: one row per navigator level, its bins as small inputs. The shape is the legacy
 * `ArrayOfArraysField` — a row per level, a bin removable while the level holds more than one, a `+`
 * to add one up to the level's bound, a `+` in the header for another level.
 */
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

  return (
    <div className="space-y-1 rounded-sm border border-border/20 bg-muted/20 p-1.5">
      <div className="flex items-center justify-between">
        <span className={LABEL_CLASS}>Levels</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          disabled={disabled}
          title="Add a level"
          onClick={() => onChange(addLevel(levels))}
        >
          <Plus className="h-3 w-3" />
        </Button>
      </div>

      {levels.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">No levels defined in current state.</p>
      ) : null}

      {levels.map((items, level) => (
        <div
          key={level}
          className="flex items-center gap-1 rounded-sm border border-border/30 bg-background/50 px-1.5 py-1"
        >
          <span className="min-w-max text-[9px] font-bold text-muted-foreground">
            Level {level + 1}:
          </span>
          {items.map((item, index) => (
            <span key={index} className="flex items-center gap-0.5">
              <Input
                type="number"
                value={String(item)}
                disabled={disabled}
                className="h-5 w-12 rounded border border-border/50 bg-muted/50 px-1 text-[9px]"
                onChange={(event) => onChange(setItem(levels, level, index, event.target.value))}
              />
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
          ))}
          {items.length < maxItems ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              disabled={disabled}
              title="Add a bin to this level"
              onClick={() => onChange(addItem(levels, level, maxItems))}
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
            title={`Remove level ${level + 1}`}
            onClick={() => onChange(removeLevel(levels, level))}
          >
            <Trash2 className="h-2.5 w-2.5" />
          </Button>
        </div>
      ))}
    </div>
  );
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

/** base-ui's `Select` maps a value to its label through `items`. */
function itemsOf(options: string[]): Record<string, string> {
  return Object.fromEntries(options.map((option) => [option, option]));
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
