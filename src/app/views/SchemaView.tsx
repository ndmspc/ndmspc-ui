import { useState } from "react";

import SchemaFields from "@/lib/explorer/schemaFields";
import { defaultArguments } from "@/lib/tools/schema";

/**
 * The schema view — every field kind the vocabulary supports, on one page.
 *
 * A diagnostic, not a demo: in a real form, a schema whose options never arrived and a widget that
 * drops them look identical, and nothing tells the two apart. Each sample here is the declaration the
 * server would send (`format`, `enum`, `items`, `title`, `hint`), the field it produces, and the value
 * that field emits as it is used — so a widget that misbehaves shows up as a wrong value, right beside
 * the declaration that asked for it.
 */
const SCHEMA_SAMPLES: readonly { name: string; note: string; property: Record<string, unknown> }[] =
  [
    {
      name: "select",
      note: "format select + enum",
      property: {
        type: "string",
        format: "select",
        title: "Select",
        enum: ["V", "VE", "D"],
        default: "V",
      },
    },
    {
      name: "selectEmpty",
      note: "format select with NO enum — the empty case, made visible",
      property: { type: "string", format: "select", title: "Select (no options)" },
    },
    {
      name: "multiselect",
      note: "format multiselect + items.enum",
      property: {
        type: "array",
        format: "multiselect",
        title: "Multi-select",
        items: { type: "string", enum: ["phi", "eta", "pt"] },
        default: ["phi"],
      },
    },
    {
      name: "multiselectCheckbox",
      note: 'multiselect with a render "checkbox" hint',
      property: {
        type: "array",
        format: "multiselect",
        render: "checkbox",
        title: "Multi-select (checkboxes)",
        items: { type: "string", enum: ["a", "b", "c"] },
      },
    },
    {
      name: "levels",
      note: "array of array of integer — the levels editor",
      property: {
        type: "array",
        title: "Levels",
        description: "A nested array of integers representing levels.",
        items: { type: "array", items: { type: "integer" } },
        default: [[0], [1, 2]],
      },
    },
    {
      name: "integers",
      note: "array of integer — a list of numbers",
      property: {
        type: "array",
        title: "List of integers",
        items: { type: "integer" },
        default: [1, 2, 3],
      },
    },
    {
      name: "strings",
      note: "array of string — a list of names",
      property: {
        type: "array",
        title: "List of strings",
        items: { type: "string" },
        default: ["phi"],
      },
    },
    {
      name: "boolean",
      note: "boolean — a checkbox",
      property: { type: "boolean", title: "Boolean", description: "A checkbox." },
    },
    { name: "number", note: "number", property: { type: "number", title: "Number", default: 1 } },
    {
      name: "string",
      note: "string",
      property: { type: "string", title: "String", default: "hello" },
    },
    {
      name: "tree",
      note: 'format "tree" + nodes — a tree picker whose value is the picked node id',
      property: {
        type: "string",
        format: "tree",
        title: "Object",
        default: "hpx",
        nodes: [
          { id: "hpx", label: "hpx;1", detail: "TH1F" },
          { id: "hprof", label: "hprof;1", detail: "TH1F" },
          {
            id: "ntuple",
            label: "ntuple;1",
            detail: "TNtuple",
            children: [
              { id: "ntuple/px", label: "px", detail: "px/F" },
              { id: "ntuple/py", label: "py", detail: "py/F" },
            ],
          },
        ],
      },
    },
    {
      name: "object",
      note: "object — the JSON fallback",
      property: { type: "object", title: "Object (JSON box)", default: { a: 1 } },
    },
  ];

/** One form over every sample, with a root hint so the form-level line is shown too. */
const SCHEMA_SAMPLE_FORM: Record<string, unknown> = {
  type: "object",
  hint: "A schema root hint, drawn above the fields — the reshape form lists its axes and bins this way.",
  properties: Object.fromEntries(SCHEMA_SAMPLES.map((sample) => [sample.name, sample.property])),
};

export default function SchemaView() {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    defaultArguments(SCHEMA_SAMPLE_FORM),
  );

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <h2 className="text-[11px] tracking-wide text-muted-foreground uppercase">
        Schema playground
      </h2>
      <p className="mt-1 mb-3 max-w-3xl text-[11px] text-muted-foreground">
        Every field kind the vocabulary supports, with the declaration that produced it and the
        value it emits. A select with nothing to select is a schema (or merge) problem rather than a
        widget one, and the two are indistinguishable in a real form.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-sm border border-border/20 p-3">
          <SchemaFields schema={SCHEMA_SAMPLE_FORM} values={values} onChange={setValues} />
        </div>
        <div className="space-y-2">
          <div className="rounded-sm border border-border/20 bg-muted/10 p-2">
            <div className="text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
              Values it emits
            </div>
            <pre className="mt-1 overflow-auto text-[10px]">{JSON.stringify(values, null, 2)}</pre>
          </div>
          {SCHEMA_SAMPLES.map((sample) => (
            <details key={sample.name} className="rounded-sm border border-border/20 p-2">
              <summary className="cursor-pointer text-[10px] font-bold tracking-tight text-muted-foreground uppercase">
                {sample.name} — {sample.note}
              </summary>
              <pre className="mt-1 overflow-auto text-[10px]">
                {JSON.stringify(sample.property, null, 2)}
              </pre>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
