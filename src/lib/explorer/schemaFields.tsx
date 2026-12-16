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
 * | `format:"password"` | a masked input (a secret such as a key's passphrase) |
 * | `format:"path"` | one path: an input, and a `Dialog` with the property's tree (`NdmspcTree`) to pick a node (its click asks for that node's parameters) |
 * | `format:"range"` | a segmented switch (as the levels editor's Multi/Names/IDs): **Last** a duration, **Between** a date and a time for each end (`./DateTimeInput`) |
 * | `boolean` | checkbox |
 * | `array` of scalars | a list editor (`./lists`) |
 * | anything else array/object | a JSON box |
 * | string/number | an input |
 *
 * A schema may also **group** fields into a titled, collapsible section (`groups: [{title, fields,
 * collapsed}]`): the field is drawn as it always is, inside a section that starts closed when the schema says
 * `"collapsed": true` and open otherwise. The arguments stay flat — a group is how the form reads, not what the
 * tool takes.
 */
import { Eye, EyeOff, ListTree, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import Disclosure from "../components/common/Disclosure";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import NdmspcTree from "../components/NdmspcTree/NdmspcTree";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import DateTimeInput from "./DateTimeInput";
import { nowValue, shiftValue } from "./datetime";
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
  binsOf,
  clampLevels,
  freeIndex,
  isLevels,
  LEVELS_UNSET,
  levelsOrderOf,
  maxItemsFor,
  removeItem,
  removeLevel,
  rowExtra,
  rowIsChanged,
  rowMenuOf,
  setItem,
  toBin,
  toLevels,
  toRow,
  unavailableChoices,
  withRowExtra,
  withoutTaken,
} from "./levels";
import type { LevelRow, Levels, LevelsRowMenu as LevelsRowMenuSpec } from "./levels";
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
import { appendRow, cellType, columnsOf, isTable, removeRow, setCell, toRows } from "./table";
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
   *
   * The second argument says the click **asks for data** another field's answer supplies (`reloads`:
   * a saved path chosen, a node picked) rather than browsing or drawing — the caller re-seeds the
   * fields whose default is that data (see `liveDefault`).
   */
  onAction?: (action: NdmspcRenderAction, reloads?: boolean) => void;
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

  // A schema may fold some of its fields into a titled section (`groups: [{title, fields, collapsed}]`) —
  // the settings worth having and not worth the room until somebody asks for them. The fields keep their
  // **flat** values (a group is presentation, not a nested argument), and the section opens with the same
  // closed-then-revealed heading the app's own state panel uses. Closed unless the schema says otherwise.
  const groups = groupsOf(schema, names);
  const groupOf = new Map<string, NdmspcFieldGroup>();
  const opens = new Map<string, NdmspcFieldGroup>();
  for (const group of groups) {
    const positions = group.fields.map((field) => names.indexOf(field)).filter((at) => at >= 0);
    if (positions.length === 0) continue;
    // It reads where its earliest field would have — so `order` decides where the section sits.
    opens.set(names[Math.min(...positions)], group);
    for (const field of group.fields) groupOf.set(field, group);
  }

  if (names.length === 0) {
    return <p className="text-[10px] text-muted-foreground">This action takes no arguments.</p>;
  }

  const fieldOf = (name: string) => (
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
  );

  return (
    <div className="space-y-1">
      {hint === "" ? null : (
        <p className="text-[10px] whitespace-pre-line text-muted-foreground">{hint}</p>
      )}
      {names.map((name) => {
        const group = opens.get(name);
        if (group !== undefined) {
          return (
            <Disclosure
              key={`group:${group.title}`}
              title={group.title}
              defaultOpen={!group.collapsed}
            >
              <div className="space-y-1 pt-1">{group.fields.map((field) => fieldOf(field))}</div>
            </Disclosure>
          );
        }
        // A field the group already drew is not drawn again at the top level.
        return groupOf.has(name) ? null : fieldOf(name);
      })}
    </div>
  );
}

/** One titled section a schema folds fields into (`groups: [...]`). */
interface NdmspcFieldGroup {
  /** What the section is called — the button that opens it. */
  title: string;
  /** Whether it starts closed. Closed unless the schema says `"collapsed": false`. */
  collapsed: boolean;
  /** The fields it holds, in the order the group names them. */
  fields: string[];
}

/**
 * A schema's field groups, read defensively: a group with no title, or with no field the schema actually
 * declares, is dropped, and a field named by two groups belongs to the first (it cannot be drawn twice).
 */
function groupsOf(
  schema: Record<string, unknown> | undefined,
  declared: string[],
): NdmspcFieldGroup[] {
  const raw = schema?.["groups"];
  if (!Array.isArray(raw)) return [];
  const known = new Set(declared);
  const taken = new Set<string>();
  const groups: NdmspcFieldGroup[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const title = typeof record["title"] === "string" ? record["title"] : "";
    if (title === "") continue;
    const fields = Array.isArray(record["fields"])
      ? record["fields"].filter(
          (one): one is string => typeof one === "string" && known.has(one) && !taken.has(one),
        )
      : [];
    if (fields.length === 0) continue;
    for (const field of fields) taken.add(field);
    groups.push({ title, collapsed: record["collapsed"] !== false, fields });
  }
  return groups;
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
  onAction?: (action: NdmspcRenderAction, reloads?: boolean) => void;
  onBadge?: (badge: NdmspcTreeBadge) => void;
  onRefresh?: (next: Record<string, unknown>) => void;
}) {
  // A secret can be looked at: this field's eye toggles between dots and the value that was typed.
  const [revealed, setRevealed] = useState(false);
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
  // A secret (an encrypted key's passphrase) is typed but never shown: same text field, masked.
  const isSecret = format === "password";
  const isRange = format === "range";
  const isPath = format === "path";
  // A few mutually exclusive choices, drawn as a row of small buttons (the levels editor's Multi / Names /
  // IDs, the range field's Last / Between). Same options as a select, just always visible — which is what
  // suits two or three answers that a user flips between.
  const isSegmented = format === "segmented" && options.length > 0;
  // What a segmented button **reads as**, when the schema's own words are too terse for the button (`use` ->
  // "Use"). Separate from `axisLabels`, which names an axis list's entries.
  const segmentedLabels = (() => {
    const labels = property["labels"];
    if (!Array.isArray(labels)) return [];
    const words = labels.filter((one): one is string => typeof one === "string");
    return words.length === options.length ? words : options;
  })();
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
          // A picker whose order is the answer (a tree's axes) reads better with the chosen ones on top.
          selectedFirst={property["selectedFirst"] === true}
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
      ) : isRange ? (
        <RangeField property={property} value={value} disabled={disabled} onChange={change} />
      ) : isSegmented ? (
        <Segmented
          label={typeof property["title"] === "string" ? (property["title"] as string) : name}
          options={segmentedLabels}
          values={options}
          value={typeof value === "string" ? value : String(property["default"] ?? "")}
          disabled={disabled}
          onChange={change}
        />
      ) : isPath ? (
        <PathField
          name={name}
          property={property}
          value={value}
          disabled={disabled}
          onChange={change}
          onAction={onAction}
        />
      ) : isList(property) ? (
        <ListField property={property} value={value} disabled={disabled} onChange={change} />
      ) : type === "array" || type === "object" ? (
        <JsonField id={id} value={value} disabled={disabled} onChange={change} />
      ) : isSecret ? (
        // A secret is masked until it is asked for: the eye beside it shows what was typed, so a
        // passphrase can be checked before it is sent (and hidden again afterwards).
        <span className="relative block">
          <Input
            id={id}
            type={revealed ? "text" : "password"}
            value={value === undefined || value === null ? "" : String(value)}
            disabled={disabled}
            title={hint}
            autoComplete="off"
            spellCheck={false}
            className={`${CONTROL_CLASS} pr-7`}
            onChange={(event) => change(event.target.value)}
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 flex w-7 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
            aria-label={revealed ? "Hide the value" : "Show the value"}
            aria-pressed={revealed}
            title={revealed ? "Hide the value" : "Show the value"}
            disabled={disabled}
            onClick={() => setRevealed((shown) => !shown)}
          >
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
        </span>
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
  selectedFirst = false,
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
  /**
   * Whether the chosen ones read **first**, in the order they were chosen, with the rest after them. A
   * picker whose order is what the answer means (the axes a tree is built on) is read top-down, so what is
   * picked belongs at the top rather than wherever the list happens to sort it.
   */
  selectedFirst?: boolean;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const selected = Array.isArray(value) ? value.map(String) : [];
  const worthOf = (at: number): string => values?.[at] ?? options[at];
  const chosenOf = (at: number): string => display?.[at] ?? options[at];

  /** The options in the order they are drawn: the chosen ones first (in their own order), then the rest. */
  const order = options.map((_, at) => at);
  if (selectedFirst) {
    const rank = (at: number): number => {
      const chosen = selected.indexOf(worthOf(at));
      return chosen === -1 ? options.length + at : chosen;
    };
    order.sort((left, right) => rank(left) - rank(right));
  }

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
        {order.map((at) => (
          <SelectItem
            key={options[at]}
            value={worthOf(at)}
            label={chosenOf(at)}
            className={OPTION_CLASS}
          >
            {options[at]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The durations a `format:"range"` field offers when the schema names none of its own.
 */
const RANGE_DURATIONS = [
  { seconds: 60, label: "1 min" },
  { seconds: 300, label: "5 min" },
  { seconds: 1800, label: "30 min" },
  { seconds: 3600, label: "1 hour" },
  { seconds: 21600, label: "6 hours" },
  { seconds: 86400, label: "24 hours" },
  { seconds: 604800, label: "1 week" },
  { seconds: 2592000, label: "1 month" },
  { seconds: 7776000, label: "3 months" },
  { seconds: 15552000, label: "6 months" },
  { seconds: 31536000, label: "1 year" },
  { seconds: 0, label: "live only" },
];

/** How a range is written, in the same segmented style as the levels editor's Multi / Names / IDs. */
const RANGE_MODES = [
  { value: "last", label: "Last" },
  { value: "window", label: "Between" },
] as const;

/**
 * A row of small buttons, one pressed: the switch the levels editor wears for Multi / Names / IDs and the
 * range field for Last / Between. Extracted so a schema can ask for it with `format:"segmented"` instead of
 * every caller re-spelling the markup and its classes.
 */
function Segmented({
  label,
  options,
  values,
  value,
  disabled,
  onChange,
}: {
  /** Accessible name for the group. */
  label: string;
  /** What each button reads as. */
  options: string[];
  /** What each button is worth, parallel to `options`. */
  values: string[];
  /** The chosen value. */
  value: string;
  disabled: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={label}>
      {options.map((option, at) => {
        const worth = values[at] ?? option;
        return (
          <button
            key={worth}
            type="button"
            disabled={disabled}
            aria-pressed={value === worth}
            onClick={() => onChange(worth)}
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-[9px] font-medium tracking-wide uppercase transition-colors disabled:opacity-50",
              value === worth
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

/** A range's value: a mode, and the numbers that mode uses (`seconds`, or `from`/`to`). */
interface RangeValue {
  mode: "last" | "window";
  seconds: number;
  from: string;
  to: string;
}

function readRange(value: unknown): RangeValue {
  const record =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    mode: record["mode"] === "window" ? "window" : "last",
    seconds: typeof record["seconds"] === "number" ? record["seconds"] : 300,
    from: typeof record["from"] === "string" ? record["from"] : "",
    to: typeof record["to"] === "string" ? record["to"] : "",
  };
}

/** The durations a tool declared for this field (`durations: [{ seconds, label }]`). */
function durationsOf(property: Property): { seconds: number; label: string }[] {
  const declared = property["durations"];
  if (!Array.isArray(declared)) return RANGE_DURATIONS;

  const out: { seconds: number; label: string }[] = [];
  for (const item of declared) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const seconds =
      typeof record["seconds"] === "number" ? record["seconds"] : Number(record["seconds"]);
    if (!Number.isFinite(seconds)) continue;
    out.push({
      seconds,
      label: typeof record["label"] === "string" ? record["label"] : String(seconds),
    });
  }
  return out.length > 0 ? out : RANGE_DURATIONS;
}

/**
 * A `format:"range"` field: a mode select — **Last** a duration, or **Between** two dates — beside the
 * input that mode uses. The value is one object, `{ mode, seconds, from, to }`: the tool reads the pair
 * its mode names, so switching modes never has to rewrite what was typed in the other one.
 */
function RangeField({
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
  const current = readRange(value);
  const durations = durationsOf(property);
  const update = (next: Partial<RangeValue>) => onChange({ ...current, ...next });

  return (
    <div className="space-y-1">
      {/* The same segmented switch the levels editor wears for Multi / Names / IDs. */}
      <div className="flex items-center gap-0.5" role="group" aria-label="Range">
        {RANGE_MODES.map((mode) => (
          <button
            key={mode.value}
            type="button"
            disabled={disabled}
            aria-pressed={current.mode === mode.value}
            onClick={() => {
              // Between starts as what Last says: up to now, and back by the chosen duration. Seeded only
              // while the window is still empty, so a hand-picked range is never overwritten.
              if (mode.value === "window" && current.from === "" && current.to === "") {
                const to = nowValue();
                update({
                  mode: "window",
                  to,
                  from: current.seconds > 0 ? shiftValue(to, -current.seconds) : "",
                });
                return;
              }
              update({ mode: mode.value });
            }}
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-[9px] font-medium tracking-wide uppercase transition-colors disabled:opacity-50",
              current.mode === mode.value
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            {mode.label}
          </button>
        ))}
      </div>
      {current.mode === "window" ? (
        <span className="space-y-1">
          <span className="flex items-center gap-1">
            <span className="w-8 shrink-0 text-[9px] tracking-tighter text-muted-foreground uppercase">
              from
            </span>
            <DateTimeInput
              className="flex-1"
              label="From"
              value={current.from}
              disabled={disabled}
              onChange={(from) => update({ from })}
            />
          </span>
          <span className="flex items-center gap-1">
            <span className="w-8 shrink-0 text-[9px] tracking-tighter text-muted-foreground uppercase">
              to
            </span>
            <DateTimeInput
              className="flex-1"
              label="To"
              value={current.to}
              disabled={disabled}
              onChange={(to) => update({ to })}
            />
          </span>
        </span>
      ) : (
        <Select
          value={String(current.seconds)}
          // The choice reads as the duration it means ("5 min"), not as the number of seconds it is worth.
          items={Object.fromEntries(
            durations.map((duration) => [String(duration.seconds), duration.label]),
          )}
          disabled={disabled}
          onValueChange={(seconds) => update({ seconds: Number(seconds) })}
        >
          <SelectTrigger className={TRIGGER_CLASS} aria-label="Duration">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {durations.map((duration) => (
              <SelectItem
                key={duration.seconds}
                value={String(duration.seconds)}
                className={OPTION_CLASS}
              >
                {duration.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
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
  onAction?: (action: NdmspcRenderAction, reloads?: boolean) => void;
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
 * What a path field holds — the dialog's open node, and the paths it offers besides the schema's own —
 * kept **outside** the component.
 *
 * Picking a node asks the tool for its parameters, and the tool answers by publishing its schema again;
 * the Inspector rebuilds its form on that, so anything held inside the field dies with it and a dialog
 * would shut on the first click (the same reason `NdmspcTree` remembers what is open elsewhere). Keyed by
 * the field's name, which does not change across those rebuilds.
 */
interface Picking {
  open: boolean;
  node: string;
  /** The paths this field offers, seeded once from the schema and then the user's own. */
  presets: string[];
  /** Whether the presets were seeded from the schema yet. */
  seeded: boolean;
}

const pickingByField = new Map<string, Picking>();

function pickingOf(name: string, offered: string[]): Picking {
  const kept = pickingByField.get(name);
  if (kept === undefined) return { open: false, node: "", presets: offered, seeded: true };
  if (kept.seeded) return kept;
  // The schema may name presets of its own: they come first, and the user's additions survive them.
  const presets = [...offered, ...kept.presets.filter((one) => !offered.includes(one))];
  const seeded = { ...kept, presets, seeded: true };
  pickingByField.set(name, seeded);
  return seeded;
}

/**
 * A `format:"path"` field: one path, chosen from a short list, edited in place, or picked from the tree.
 *
 * The combo holds the paths worth keeping — the schema's `items` (one may be the empty string, shown as
 * "(empty)") and whatever the **+** button added — while the input beside it holds the path itself, so a
 * selected path can be edited (`*` included) and saved back with **+**. Picking a node in the tree writes
 * its id into the field and asks the tool what that node publishes, which is what fills the parameters
 * multiselect next to it; selecting such a path from the combo asks the same, unless it names a wildcard
 * (then there is no single node to ask about). **Use** only writes the path.
 */
function PathField({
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
  onAction?: (action: NdmspcRenderAction, reloads?: boolean) => void;
}) {
  const nodes = nodesOf(property);
  const text = value === undefined || value === null ? "" : String(value);
  // A predicate names its levels by position (`group/farm/cluster/node`), so the node is the first
  // `levels` segments; anything after them is a parameter list the field displays as it was written.
  const depth = levelsOf(property).length || 4;
  const segments = text.split("/").filter((one) => one !== "");
  const node = segments.slice(0, depth).join("/");

  const picking = pickingOf(name, presetsOf(property));
  const [, redraw] = useState(0);
  const update = (next: Picking): void => {
    pickingByField.set(name, next);
    redraw((count) => count + 1);
  };

  /**
   * Ask the tool what the path publishes: the property's own `loadParameters` action, with `$path` replaced
   * by the path. It is asked for wildcards too — the tool answers with every node they match — so choosing
   * a saved path always fills the parameters multiselect beside this field.
   */
  const askForParameters = (path: string): void => {
    if (path === "") return;
    const template = asObject(property["loadParameters"]);
    if (template === undefined) return;
    const route = template["path"];
    const method = template["method"];
    if (typeof route !== "string" || typeof method !== "string") return;

    const payload: Record<string, unknown> = {};
    for (const [key, one] of Object.entries(asObject(template["payload"]) ?? {})) {
      payload[key] = one === "$path" ? path : one;
    }
    onAction?.({ type: "http", method, path: route, payload }, true);
  };

  const write = (path: string): void => onChange(path);

  const presets = picking.presets;
  // The empty entry is how a new path starts: pick it, type or pick a node, then save it with **+**. A field can
  // name it (`newLabel`) — "new" on its own reads as a value rather than as "nothing chosen yet", and a field
  // whose paths are what the step is *about* wants to say so.
  const newLabel =
    typeof property["newLabel"] === "string" ? (property["newLabel"] as string) : "new";
  const labels = Object.fromEntries(presets.map((one) => [one, one === "" ? newLabel : one]));

  return (
    <div className="space-y-1">
      <span className="flex items-center gap-1">
        <Select
          value={text}
          items={labels}
          disabled={disabled || presets.length === 0}
          onValueChange={(next) => {
            if (next === null) return;
            write(next);
            askForParameters(next);
          }}
        >
          <SelectTrigger
            className="h-7 w-full min-w-0 rounded-sm border-none bg-muted/30 px-2 text-[10px] shadow-none"
            aria-label="Saved paths"
          >
            <SelectValue placeholder={newLabel} />
          </SelectTrigger>
          <SelectContent>
            {presets.map((one) => (
              <SelectItem key={one} value={one} label={labels[one]} className={OPTION_CLASS}>
                {labels[one]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground"
          // Only a path that is already saved has nothing to add: **new** is enabled so an entry can be
          // written and kept in one flow.
          disabled={disabled || (text !== "" && presets.includes(text))}
          title="Keep this path in the list, and load its parameters"
          onClick={() => {
            if (text !== "" && !presets.includes(text))
              update({ ...picking, presets: [...presets, text] });
            askForParameters(text);
          }}
        >
          <Plus className="h-3 w-3" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground"
          disabled={disabled || nodes.length === 0}
          title="Pick a node from the tree"
          onClick={() => update({ ...picking, open: true, node })}
        >
          <ListTree className="h-3 w-3" />
        </Button>
      </span>

      <Input
        value={text}
        disabled={disabled}
        spellCheck={false}
        className={CONTROL_CLASS}
        title={text}
        onChange={(event) => write(event.target.value)}
      />

      <Dialog
        open={picking.open}
        onOpenChange={(next) => {
          if (!next) update({ ...picking, open: false });
        }}
      >
        {/* A tree is what the dialog is for, so it gets the room: a wide panel and a tall, scrolling tree
            rather than a narrow box that shows three paths at a time. */}
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-[11px]">Pick a node</DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] min-h-96 overflow-auto rounded-sm border border-border/20 bg-muted/20 p-1.5">
            <NdmspcTree
              nodes={nodes}
              selectedId={picking.node === "" ? node : picking.node}
              controls={false}
              onNodeClick={(one: NdmspcTreeNode) => update({ ...picking, node: one.id })}
              onToggle={(one: NdmspcTreeNode, open: boolean) => {
                if (open && one.children === undefined && one.loadAction !== undefined)
                  onAction?.(one.loadAction);
              }}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => update({ ...picking, open: false })}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={picking.node === ""}
              onClick={() => {
                write(picking.node);
                update({ ...picking, open: false });
                askForParameters(picking.node);
              }}
            >
              Use
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The paths a `format:"path"` field offers to begin with (its schema's `presets`, empty allowed). */
function presetsOf(property: Property): string[] {
  const offered = property["presets"];
  return Array.isArray(offered)
    ? offered.filter((one): one is string => typeof one === "string")
    : [];
}

/** The level names the range's tree runs through (the depth a path's node half has). */
function levelsOf(property: Property): string[] {
  const declared = property["levels"];
  if (!Array.isArray(declared)) return [];
  return declared.filter((one): one is string => typeof one === "string");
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
  const given = toRows(property, value);
  // An array field starts as `[]` (see `defaultArguments`), so a table whose tool publishes default **rows**
  // would otherwise show "No rows" for ever: they are the starting rows. They are also **taken** into the
  // value once, so what the table shows is what the step sends — a row read from the schema and a row the user
  // edits are then the same thing.
  const defaults = toRows(property, property["default"]);
  const all = given.length === 0 ? defaults : given;
  useEffect(() => {
    if (given.length === 0 && defaults.length > 0 && !disabled) onChange(defaults);
  }, [given.length, defaults, disabled, onChange]);
  const shown = all
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => rowShown(row, property, values));
  // A table the tool **fills** (`filterBy`) follows another field, so its rows are not the user's to add or
  // remove; every other table is a list the user edits — a run's several queries, say.
  const editable = !disabled && property["filterBy"] === undefined;
  if (shown.length === 0) {
    return (
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
        <span>No rows.</span>
        {editable ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="Add a row"
            onClick={() => onChange(appendRow(all, columns))}
          >
            <Plus className="h-3 w-3" />
          </Button>
        ) : null}
      </div>
    );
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
        {/* One control column, beside the values: a row is added or dropped here rather than by editing a
            cell, so no column's own meaning is overloaded. */}
        {editable ? (
          <div className="flex flex-col">
            {/* A blank heading that still occupies a line box, as a boolean column's does: an `sr-only`
                one has no height, and every row below it then sits a line-height too high — out of step
                with the inputs beside it. */}
            <div className="border-b border-border/20 py-1">
              <span className="block text-[10px]">&nbsp;</span>
            </div>
            {shown.map(({ index }, at) => (
              <div
                key={index}
                className={`py-1 ${at < shown.length - 1 ? "border-b border-border/10" : ""}`}
              >
                {/* `h-6`, the height of every cell's control: the buttons are then centred on the inputs
                    they act on rather than a few pixels above them. */}
                <span className="flex h-6 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title="Add a row"
                    onClick={() => onChange(appendRow(all, columns))}
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title="Remove this row"
                    onClick={() => onChange(removeRow(all, index))}
                  >
                    {/* A bin, like every other remove in the forms: a bare ✕ reads as "close this", and a
                        row is not a thing to close. */}
                    <Trash2 className="h-2.5 w-2.5" />
                  </Button>
                </span>
              </div>
            ))}
          </div>
        ) : null}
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
 *
 * The property may also say the order a row reads in (`order`): the list's own, or — for a tool that reads
 * the row as a projection — the order the axes were **picked** in (see `toRow`).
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
  const given = toLevels(value);
  const maxItems = maxItemsFor(property);
  const labels = axisLabelsOf(property);
  const names = axisNamesOf(property);
  // Read by the axes this object **has**: an index past them is no option of the list, so a row reaching
  // for one draws only the axes it names (a held step is corrected where it is carried — see `stackOf`, so
  // the value and the row agree).
  const levels = clampLevels(given, labels.length, maxItems, property);
  const groupLabel = wordOf(property, "groupLabel", "Levels");
  const itemLabel = wordOf(property, "itemLabel", "Level");
  /** What a row may carry beside its bins (`stats`, say), or undefined when it carries nothing. */
  const menu = rowMenuOf(property);
  /** Whether an axis may stand in **one** row only: a navigator's may not (each axis is one level's),
   *  a projection's may (the same axis is legible in several). */
  const unique = property["unique"] === true;
  const [view, setView] = useState<LevelsView>("multi");
  /** What each option is worth (its index), and what a chosen one reads as (the axis' own name, where the
   *  list spells out its number and its bins). */
  const worths = labels.map((_, at) => String(at));
  const words = names.length > 0 ? names : undefined;

  /** The rows with one of them replaced (the Multi select picks a set; the other rows keep their place). */
  const withRow = (level: number, items: number[]): Levels =>
    levels.map((row, at) => (at === level ? items : row));

  /** Rows changed, with the axes taken off the others where the tool says the axes are unique. */
  const keepUnique = (rows: Levels, level: number, taken: number[]): Levels =>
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
    for (const one of binsOf(row)) if (one >= 0 && one < total) placed.add(one);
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

      {levels.map((row, level) => {
        const items = binsOf(row);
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
                // The axes keep the order the property asks for — the list's, or the one they were picked
                // in — and a pick past the bound is dropped rather than silently making a projection of
                // more axes than an object can project onto. Unique axes are taken off the other rows — a
                // row may not hold one another already has.
                onChange={(picked) => {
                  const chosen = toRow(
                    Array.isArray(picked) ? picked : [],
                    levelsOrderOf(property),
                    maxItems,
                  );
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
            {menu !== undefined ? (
              <LevelsRowMenu
                menu={menu}
                row={row}
                // What the property says this row cannot use yet — the tool's own words (`needsBins`), so
                // the editor holds no knowledge of what a choice means, only of what the tool allows.
                unavailable={unavailableChoices(menu, items.length)}
                disabled={disabled}
                onChange={(next) => onChange(withRowExtra(menu, levels, level, next))}
              />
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

/**
 * A levels row's own menu: a button at the end of the row opening a multiselect of what the row may carry
 * beside its bins (`rowMenu`).
 *
 * The property owns every word of it — the title, the choices, and which choices a row of this many bins
 * cannot use (`needsBins`, passed as `unavailable`). The editor knows nothing about what a choice means,
 * so the same control serves a projection's statistics, a fit's parameters, or anything else a tool wants
 * a row to remember.
 */
function LevelsRowMenu({
  menu,
  row,
  unavailable,
  disabled,
  onChange,
}: {
  menu: LevelsRowMenuSpec;
  row: LevelRow;
  /** The choices this row cannot use yet — greyed, and not offered. */
  unavailable: string[];
  disabled: boolean;
  onChange: (value: unknown[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const chosen = rowExtra(menu, row);
  const changed = rowIsChanged(menu, row);
  // The choices are the property's own. One already chosen stays chosen and is drawn as it is, so a value
  // the tool does honour is never silently dropped; one the row cannot use yet is greyed and cannot be
  // picked until the row has the bins it needs.
  const options = menu.enum ?? [];

  const pick = (next: string[]): void => onChange(next);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          aria-label={menu.title}
          title={
            changed
              ? `${menu.title}: ${chosen.join(", ")}`
              : `${menu.title} (default: ${menu.default.join(", ")})`
          }
          data-tour="field:levels:menu"
          className={cn("relative text-muted-foreground", changed && "text-primary")}
        >
          <SlidersHorizontal className="h-2.5 w-2.5" />
          {changed ? (
            <span className="absolute top-0 right-0 size-1 rounded-full bg-primary" />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="mb-1 text-[9px] font-bold tracking-wide text-muted-foreground uppercase">
          {menu.title}
        </p>
        {menu.description === "" ? null : (
          <p className="mb-1.5 text-[9px] text-muted-foreground">{menu.description}</p>
        )}
        {options.length === 0 ? (
          <p className="text-[10px] text-muted-foreground">No choices.</p>
        ) : (
          <div className="flex flex-col gap-0.5">
            {options.map((option) => {
              const off = unavailable.includes(option);
              const on = chosen.includes(option);
              return (
                <label
                  key={option}
                  className={cn(
                    "flex items-center gap-1.5 rounded-sm px-1 py-0.5 text-[10px]",
                    off && !on ? "text-muted-foreground/60" : "text-foreground",
                  )}
                  title={off && !on ? `${option} is not available for this row yet` : option}
                >
                  <input
                    type="checkbox"
                    className="size-3.5 accent-primary"
                    checked={on}
                    disabled={disabled || (off && !on)}
                    onChange={(event) =>
                      pick(
                        event.target.checked
                          ? [...chosen, option]
                          : chosen.filter((one) => one !== option),
                      )
                    }
                  />
                  {option}
                </label>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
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
