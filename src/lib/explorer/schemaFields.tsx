/**
 * NDMSPC UI — schema-driven fields.
 *
 * Turns an action's `inputSchema` properties into inputs, so an action can be filled in and run from
 * the Explorer. Ported in spirit from the legacy `app_old/components/forms/SidebarForm.tsx`
 * (`RecursiveTreeFields`) but pared down to the shapes the ndmspc tools declare: an `enum` is a
 * picker, a string/number an input, a boolean a checkbox. An array/object (e.g. `levels`) stays a
 * JSON box — the same shape the tools panel uses — until a dedicated editor earns its place.
 */
import { useState } from "react";

import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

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
}

/** The transport's `method` and the node `path` are the panel's to set, not the user's. */
const HIDDEN = new Set(["method", "path"]);

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 font-mono text-[11px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
const TEXTAREA_CLASS =
  "min-h-16 w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-[11px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

export default function SchemaFields({ schema, values, onChange, disabled }: SchemaFieldsProps) {
  const properties = propertiesOf(schema);
  const names = Object.keys(properties).filter((name) => !HIDDEN.has(name));

  if (names.length === 0) {
    return <p className="text-[11px] text-muted-foreground">This action takes no arguments.</p>;
  }

  return (
    <div className="space-y-2">
      {names.map((name) => (
        <SchemaField
          key={name}
          name={name}
          property={properties[name]}
          value={values[name]}
          disabled={disabled ?? false}
          onChange={(value) => onChange({ ...values, [name]: value })}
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
}: {
  name: string;
  property: Property;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const id = `ndmspc-field-${name}`;
  const type = typeof property["type"] === "string" ? (property["type"] as string) : "string";
  const description =
    typeof property["description"] === "string" ? (property["description"] as string) : "";
  const hint = description === "" ? undefined : description;
  const options = enumOf(property);
  const numeric = type === "number" || type === "integer";

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-[11px] text-muted-foreground" title={hint}>
        {name}
      </Label>
      {options.length > 0 ? (
        <select
          id={id}
          value={value === undefined || value === null ? "" : String(value)}
          disabled={disabled}
          title={hint}
          onChange={(event) => onChange(event.target.value)}
          className={SELECT_CLASS}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : type === "boolean" ? (
        <Label htmlFor={id} className="text-[11px] font-normal text-foreground">
          <input
            id={id}
            type="checkbox"
            checked={value === true}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
          />
          {description === "" ? name : description}
        </Label>
      ) : type === "array" || type === "object" ? (
        <JsonField id={id} value={value} disabled={disabled} onChange={onChange} />
      ) : (
        <Input
          id={id}
          type={numeric ? "number" : "text"}
          value={value === undefined || value === null ? "" : String(value)}
          disabled={disabled}
          title={hint}
          className="font-mono text-[11px]"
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

/** The string options of an `enum` property. */
function enumOf(property: Property): string[] {
  const values = property["enum"];
  if (!Array.isArray(values)) return [];
  return values.filter((value): value is string => typeof value === "string");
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
