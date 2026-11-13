/**
 * The schema-driven form: a field's shape decides its widget, and the `order` it declares decides the
 * order they read in.
 *
 * `format:"range"` is the case that shipped wrong once: its value is an object, and the generic
 * `object → JSON box` branch used to run before the range branch, so the picker never appeared. The test
 * pins the precedence — a range is a picker, not a JSON box.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import SchemaFields from "./schemaFields";

const RANGE_SCHEMA = {
  type: "object",
  order: ["range"],
  properties: {
    range: {
      type: "object",
      format: "range",
      title: "Range",
      default: { mode: "last", seconds: 300, from: "", to: "" },
      durations: [
        { seconds: 300, label: "5 min" },
        { seconds: -1, label: "all" },
      ],
    },
  },
};

describe("SchemaFields", () => {
  it("draws a format:range field as the picker, not as a JSON box", () => {
    const html = renderToStaticMarkup(
      <SchemaFields schema={RANGE_SCHEMA} values={{}} onChange={() => {}} />,
    );

    expect(html).not.toContain("<textarea");
    expect(html).toContain("Last");
    expect(html).toContain("Between");
    // The duration picker is the tab's content (a select; its label shows on open, its value here).
    expect(html).toContain('aria-label="Duration"');
    expect(html).toContain('value="300"');
  });

  it("draws a format:path field as a path with its tree picker, not as a JSON box", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["predicate"],
          properties: {
            predicate: {
              type: "string",
              format: "path",
              title: "Predicate",
              nodes: [{ id: "alice", label: "alice", detail: "GROUP", expandable: true }],
            },
          },
        }}
        values={{ predicate: "alice/CERN/ALICE_Sites_Jobs_Summary/UPB|DONE_jobs" }}
        onChange={() => {}}
      />,
    );

    expect(html).not.toContain("<textarea");
    // The value is the field's text, and the way to change it is the picker beside it.
    expect(html).toContain("alice/CERN/ALICE_Sites_Jobs_Summary/UPB|DONE_jobs");
    expect(html).toContain("Pick a node from the tree");
  });

  it("names the empty entry of a path combo when the field asks for it", () => {
    // `ml/subscribe`'s predicate: the first entry is the path you type, and its own name is the instruction —
    // "new" reads as a value, "New predicate" as something still to choose.
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["predicate"],
          properties: {
            predicate: {
              type: "string",
              format: "path",
              title: "Predicate",
              newLabel: "New predicate",
              presets: ["", "alice/*/ALICE::*::EOS_xrootd_Nodes/*"],
              nodes: [],
            },
          },
        }}
        values={{ predicate: "" }}
        onChange={() => {}}
      />,
    );

    expect(html).toContain("New predicate");
    expect(html).not.toContain(">new<");
  });

  it("draws a multiselect's choices ticked when the value carries them", () => {
    // The step's starting value is the schema's default (the values a tool published, the first choice of
    // a list), so a multiselect that ignored it would open with nothing chosen and answer "pick something".
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          properties: {
            tags: {
              type: "array",
              format: "multiselect",
              render: "checkbox",
              title: "Tags",
              items: { type: "string", enum: ["tag_a", "tag_b"] },
              default: ["tag_a"],
            },
          },
        }}
        values={{ tags: ["tag_a"] }}
        onChange={() => {}}
      />,
    );

    expect(html.match(/checked/g)?.length).toBe(1);
    expect(html).toContain("tag_a");
    expect(html).toContain("tag_b");
  });

  it("reads the fields in the order the schema declares", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["second", "first"],
          properties: {
            first: { type: "string", title: "First" },
            second: { type: "string", title: "Second" },
          },
        }}
        values={{}}
        onChange={() => {}}
      />,
    );

    const second = html.indexOf("field:second");
    const first = html.indexOf("field:first");
    expect(second).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(second);
  });
});

describe("a schema's field groups", () => {
  const GROUPED = {
    type: "object",
    order: ["url", "cert", "key"],
    properties: {
      url: { type: "string", title: "URL" },
      cert: { type: "string", title: "Certificate" },
      key: { type: "string", title: "Key" },
    },
    groups: [{ title: "Advanced", fields: ["cert", "key"] }],
  };

  it("folds its fields into a section that starts closed", () => {
    const html = renderToStaticMarkup(
      <SchemaFields schema={GROUPED} values={{}} onChange={() => {}} />,
    );

    // The top-level field first, then the section's heading — and nothing of what it holds.
    expect(html).toContain('data-tour="field:url"');
    expect(html).toContain("Advanced");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('data-tour="field:cert"');
    expect(html).not.toContain('data-tour="field:key"');
    expect(html.indexOf("field:url")).toBeLessThan(html.indexOf("Advanced"));
  });

  it("starts open when the schema says collapsed: false", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          ...GROUPED,
          groups: [{ title: "Advanced", fields: ["cert", "key"], collapsed: false }],
        }}
        values={{}}
        onChange={() => {}}
      />,
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-tour="field:cert"');
    expect(html).toContain('data-tour="field:key"');
  });

  it("ignores a group naming nothing it declares, and never draws a field twice", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          ...GROUPED,
          groups: [
            { title: "Empty", fields: ["missing"] },
            { title: "Advanced", fields: ["cert", "cert", "key"] },
            // `key` already belongs to Advanced, so this group is left with nothing and is dropped.
            { title: "Also", fields: ["key"] },
          ],
        }}
        values={{}}
        onChange={() => {}}
      />,
    );

    expect(html).not.toContain("Empty");
    expect(html).not.toContain("Also");
    expect(html).toContain("Advanced");
    // The ungrouped field still reads at the top level, and a grouped one only inside its section.
    expect(html.match(/data-tour="field:url"/g)?.length).toBe(1);
    expect(html).not.toContain('data-tour="field:key"');
  });
});

describe("a table's default rows", () => {
  it("draws them while the value is still empty", () => {
    // An array field starts as `[]`, so a table that only read the value would show "No rows" for ever — and a
    // tool's published rows (the loads a run collected) would never be seen.
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          properties: {
            ranges: {
              type: "array",
              format: "table",
              title: "Ranges",
              columns: [
                { key: "load", title: "Load", type: "string", readOnly: true },
                { key: "min", title: "min", type: "number" },
              ],
              default: [{ load: "cpu_usage", min: 0 }],
            },
          },
        }}
        values={{ ranges: [] }}
        onChange={() => {}}
      />,
    );

    expect(html).toContain("cpu_usage");
    expect(html).not.toContain("No rows");
  });
});

describe("a levels field against the object's axes", () => {
  const LEVELS = {
    type: "object",
    properties: {
      levels: {
        type: "array",
        format: "levels",
        title: "Levels",
        unique: true,
        axisLabels: ["Farm"],
        items: { type: "array", items: { type: "integer" } },
      },
    },
  };

  it("reads a row by the axes it has, dropping an id that names none", () => {
    // A step carried over from a file with more axes keeps `[[0, 1]]`. Against a one-axis object the second
    // id names nothing, so the row must not read "Farm, 1" — and the id must not be sent.
    const html = renderToStaticMarkup(
      <SchemaFields schema={LEVELS} values={{ levels: [[0, 1]] }} onChange={() => {}} />,
    );

    expect(html).toContain(">Farm<");
    expect(html).not.toContain("Farm, 1");
  });
});
