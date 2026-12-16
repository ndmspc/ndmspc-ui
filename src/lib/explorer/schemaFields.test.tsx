/**
 * The schema-driven form: a field's shape decides its widget, and the `order` it declares decides the
 * order they read in.
 *
 * `format:"range"` is the case that shipped wrong once: its value is an object, and the generic
 * `object → JSON box` branch used to run before the range branch, so the picker never appeared. The test
 * pins the precedence — a range is a picker, not a JSON box.
 *
 * jsdom, because one of these clicks a button: a rendered string cannot tell a live control from a dead
 * one (see the `+` of a levels field at the end).
 */
// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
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

describe("a boolean argument", () => {
  /**
   * The reshape step's **Rebuild** flag is declared `{type:"boolean"}` by the tool macro, so it has to be
   * drawn as a checkbox that can be ticked — a "boolean → JSON box" or "boolean → text input" slip would
   * leave no way to ask for a fresh reshape. The label is the description (the convention the tool's
   * existing booleans follow), so a description is also what a person reads it as.
   */
  it("draws a boolean field as a checkbox, labelled by its description", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["refresh"],
          properties: {
            refresh: {
              type: "boolean",
              title: "Rebuild",
              default: false,
              description: "Reshape again even when this combination is already stored.",
            },
          },
        }}
        values={{ refresh: false }}
        onChange={() => {}}
      />,
    );

    expect(html).toContain('type="checkbox"');
    expect(html).toContain("Reshape again even when this combination is already stored.");
    expect(html).not.toContain("<textarea");
    // Unticked when off, so the default state reads as "use the stored one".
    expect(html).not.toContain("checked");
  });

  it("shows the flag ticked when the schema's value is on", () => {
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["refresh"],
          properties: { refresh: { type: "boolean", description: "Reshape again." } },
        }}
        values={{ refresh: true }}
        onChange={() => {}}
      />,
    );

    expect(html).toContain('type="checkbox"');
    expect(html).toContain("checked");
  });
});

describe("a segmented choice", () => {
  /**
   * The reshape step's cache mode is four answers a user flips between, so it is drawn as a row of buttons
   * rather than a dropdown. The value is the option's **word** (`use`), not its label (`Use`) — that is what
   * the tool receives, and the two must not be confused.
   */
  const SCHEMA = {
    type: "object",
    order: ["cache"],
    properties: {
      cache: {
        type: "string",
        format: "segmented",
        title: "Reshape cache",
        enum: ["use", "use-or-store", "rebuild", "ignore"],
        labels: ["Use", "Use & store", "Rebuild", "Ignore"],
        default: "use",
      },
    },
  };

  it("draws one button per option, with the chosen one pressed", () => {
    const html = renderToStaticMarkup(
      <SchemaFields schema={SCHEMA} values={{ cache: "rebuild" }} onChange={() => {}} />,
    );

    expect(html).toContain(">Use<");
    expect(html).toContain(">Rebuild<");
    expect(html).toContain(">Ignore<");
    expect(html).toContain(">Use &amp; store<");
    // Buttons, not a dropdown, and exactly one of them pressed.
    expect(html).toContain('type="button"');
    expect(html).not.toContain("<select");
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1);
    expect(html).toContain('aria-pressed="true"');
  });

  it("falls back to the schema's default when nothing is chosen", () => {
    const html = renderToStaticMarkup(
      <SchemaFields schema={SCHEMA} values={{}} onChange={() => {}} />,
    );

    expect(html).toContain('aria-pressed="true"');
    // The `use` button is the one pressed, so it carries the styling the chosen one wears.
    expect(html).toContain("text-primary");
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

  it("sits where its earliest field would, so `order` decides the section's place", () => {
    // The reshape step's shape: what the reshape *is* comes first, and everything about where the result is
    // kept folds into one open section below it.
    const html = renderToStaticMarkup(
      <SchemaFields
        schema={{
          type: "object",
          order: ["binningName", "levels", "cache", "cacheFile", "nWorkers"],
          properties: {
            levels: { type: "array", title: "Levels" },
            binningName: { type: "string", title: "Binning" },
            cache: { type: "string", title: "Mode", format: "segmented", enum: ["use", "rebuild"] },
            cacheFile: { type: "string", title: "Store in", enum: ["", "/a.root"] },
            nWorkers: { type: "integer", title: "Workers" },
          },
          groups: [
            { title: "Cache", fields: ["cache", "cacheFile", "nWorkers"], collapsed: false },
          ],
        }}
        values={{}}
        onChange={() => {}}
      />,
    );

    // Binning, then the levels, then the section — not the schema's own key order.
    const binning = html.indexOf("field:binningName");
    const levels = html.indexOf("field:levels");
    // The section's heading is the button's own text, not the low-case it uses in its `title` attribute.
    const section = html.indexOf("</svg>Cache<");
    expect(binning).toBeGreaterThan(-1);
    expect(binning).toBeLessThan(levels);
    expect(levels).toBeLessThan(section);

    // Open, holding all three, in the order the group names them.
    expect(html).toContain('aria-expanded="true"');
    const mode = html.indexOf("field:cache");
    const storeIn = html.indexOf("field:cacheFile");
    const workers = html.indexOf("field:nWorkers");
    expect(mode).toBeGreaterThan(section);
    expect(mode).toBeLessThan(storeIn);
    expect(storeIn).toBeLessThan(workers);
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

describe("a levels row's own menu", () => {
  const withMenu = {
    type: "object",
    properties: {
      levels: {
        type: "array",
        format: "levels",
        title: "Projections",
        axisLabels: ["Farm"],
        items: { type: "array", items: { type: "integer" } },
        rowMenu: {
          key: "stats",
          title: "Statistics",
          description: "What each bin keeps.",
          items: { type: "string", enum: ["entries", "mean"] },
          default: ["entries"],
        },
      },
    },
  };

  it("draws the menu button when the property declares one", () => {
    const html = renderToStaticMarkup(
      <SchemaFields schema={withMenu} values={{ levels: [[0]] }} onChange={() => {}} />,
    );
    // The trigger is the only control carrying the menu's own title as its label.
    expect(html).toContain('aria-label="Statistics"');
  });

  it("draws no menu when it declares none, so every other levels field is untouched", () => {
    const plain = {
      type: "object",
      properties: {
        levels: {
          type: "array",
          format: "levels",
          title: "Levels",
          axisLabels: ["Farm"],
          items: { type: "array", items: { type: "integer" } },
        },
      },
    };
    const html = renderToStaticMarkup(
      <SchemaFields schema={plain} values={{ levels: [[0]] }} onChange={() => {}} />,
    );
    expect(html).not.toContain("Statistics");
    expect(html).not.toContain("field:levels:menu");
  });
});

/**
 * The `+` of a levels field, clicked for real.
 *
 * Every other test here renders static markup, which cannot tell a working button from a dead one — and
 * this button *was* dead: a new row of a non-unique field starts on the not-chosen marker (`-1`), and
 * `clampLevels` filtered it away, so the row vanished in the same tick it was added. That is invisible to
 * a markup assertion and to a pure-function test of `clampLevels` alone — it takes a click to see.
 */
describe("adding a row to a non-unique levels field", () => {
  const PROJECTIONS = {
    type: "object",
    properties: {
      projections: {
        type: "array",
        title: "Projections",
        items: { type: "array", items: { type: "integer" } },
        axisLabels: ["CPU_iowait", "Load1"],
        axisNames: ["CPU_iowait", "Load1"],
        groupLabel: "Projections",
        itemLabel: "Projection",
        unique: false,
        order: "pick",
        default: [],
      },
    },
  };

  it("keeps the row it just added", async () => {
    let latest: Record<string, unknown> = { projections: [] };
    const host = document.createElement("div");
    document.body.appendChild(host);

    // React 19 exposes `act` only in a test build, so the root is driven by hand and flushed a microtask.
    const root = createRoot(host);
    const render = (values: Record<string, unknown>) =>
      root.render(
        <SchemaFields
          schema={PROJECTIONS}
          values={values}
          onChange={(next) => {
            latest = next;
            render(next);
          }}
        />,
      );

    render(latest);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const plus = [...host.querySelectorAll("button")].find(
      (one) => one.title === "Add a projection",
    );
    expect(plus).toBeTruthy();
    plus!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The marker, not a real index: nothing is picked on the user's behalf.
    expect(latest["projections"]).toEqual([[-1]]);
    // And it is drawn, not only held.
    expect(host.textContent).toContain("Projection 1");
    root.unmount();
  });

  it("adds a query row to a table, and can drop it again", async () => {
    // The run's `queries` table: a user types a second expression rather than only editing defaults.
    const QUERIES = {
      type: "object",
      order: ["queries"],
      properties: {
        queries: {
          type: "array",
          format: "table",
          title: "More queries",
          columns: [
            { key: "query", title: "Query", type: "string" },
            { key: "table", title: "Table", type: "string" },
          ],
          default: [],
        },
      },
    };

    let latest: Record<string, unknown> = { queries: [] };
    const host = document.createElement("div");
    document.body.appendChild(host);

    const root = createRoot(host);
    const render = (values: Record<string, unknown>) =>
      root.render(
        <SchemaFields
          schema={QUERIES}
          values={values}
          onChange={(next) => {
            latest = next;
            render(next);
          }}
        />,
      );

    render(latest);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // "No rows." still offers the way out of it.
    expect(host.textContent).toContain("No rows.");
    const add = [...host.querySelectorAll("button")].find((one) => one.title === "Add a row");
    expect(add).toBeTruthy();
    add!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(latest["queries"]).toEqual([{ query: "", table: "" }]);
    expect(host.textContent).toContain("Query");

    // And the row can go again.
    const drop = [...host.querySelectorAll("button")].find(
      (one) => one.title === "Remove this row",
    );
    expect(drop).toBeTruthy();
    drop!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(latest["queries"]).toEqual([]);

    root.unmount();
  });
});
