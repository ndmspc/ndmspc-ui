/**
 * NDMSPC UI — the tool reference the Help panel shows.
 *
 * Reads whatever the room advertises (`tools/list`) into a shape a reader can
 * scan: one entry per tool, grouped by the tool's family, each carrying the
 * server's own words — its `title`, `description`, the HTTP methods it accepts
 * (the schema's `method` field), what must have run before it (`dependsOn`) and
 * its arguments. Nothing here is written per tool: a tool is added, renamed or
 * removed on the server alone.
 */
import type { NdmspcMcpTool } from "../mcp";
import { groupTools } from "../tools";
import { tourLabelOf, tourRefsOf } from "./tools";

/** One argument a tool accepts, as its schema declares it. */
export interface NdmspcTourToolField {
  /** The argument's key, as the tool takes it. */
  key: string;
  /** Its display name (the schema's `title`, else the key). */
  title: string;
  /** Its JSON type, when declared. */
  type: string;
  /** Its `format` hint, when declared (e.g. `select`, `tree`). */
  format: string;
  /** The values it offers, when it offers a fixed set (`enum`, or `items.enum`). */
  options: string[];
  /** Its declared default, when it has one. */
  defaultValue: unknown;
  /** Whether a default was declared. */
  hasDefault: boolean;
}

/** One tool, as the reference shows it. */
export interface NdmspcTourTool {
  /** Full tool name (`ngnt_open`). */
  name: string;
  /** The name within its group (`open`). */
  action: string;
  /** The tool's group (`ngnt`); "" when it has none. */
  group: string;
  /** Display name: the tool's `title`, else its action. */
  title: string;
  /** The server's description. */
  description: string;
  /** HTTP methods the tool accepts. */
  methods: string[];
  /** Actions that must have run first, as the server publishes them (`ngnt/open`). */
  dependsOn: string[];
  /** Whether the tool works through its own form rather than a Run button. */
  internal: boolean;
  /** Whether the tool declares a guided tour (so the reference offers a Tour for it). */
  hasTutorial: boolean;
  /** How that tour is named for a user: its own name, else the tool's title, else its action. */
  label: string;
  /** What that tour is called (the tool's own words); "" when it declares none. */
  tourName: string;
  /** What that tour does, in one line; "" when it declares none. */
  tourDescription: string;
  /** Its arguments. */
  fields: NdmspcTourToolField[];
}

/** Tools of one family (`ngnt`, `browser`, `slurm`, …). */
export interface NdmspcTourToolGroup {
  /** The group's name; "" for tools without a prefix. */
  name: string;
  /** What to call it (`name`, or the ungrouped label). */
  label: string;
  /** Its tools, in the order the server listed them. */
  tools: NdmspcTourTool[];
}

/** The reference: every advertised tool, grouped the way the tools view groups them. */
export function tourCatalogue(tools: NdmspcMcpTool[]): NdmspcTourToolGroup[] {
  return groupTools(tools).map((group) => ({
    name: group.name,
    label: group.label,
    tools: group.tools.map((entry) => {
      // A tool may declare several tours; the reference sums it up by the first, and says whether it
      // offers any at all.
      const refs = tourRefsOf(entry.tool);
      return {
        name: entry.tool.name,
        action: entry.action,
        group: group.name,
        title: entry.tool.title ?? entry.action,
        description: entry.tool.description,
        methods: methodsOf(entry.tool.inputSchema),
        dependsOn: entry.tool.dependsOn ?? [],
        internal: entry.tool.runButton === false,
        hasTutorial: refs.length > 0,
        label: refs.length === 0 ? (entry.tool.title ?? entry.action) : tourLabelOf(refs[0]!),
        tourName: refs[0]?.tutorial.name ?? "",
        tourDescription: refs[0]?.tutorial.description ?? "",
        fields: fieldsOf(entry.tool.inputSchema),
      };
    }),
  }));
}

/** The methods a tool accepts, from the schema's `method` field. Defaults to POST. */
function methodsOf(schema: Record<string, unknown>): string[] {
  const options = enumOf(propertyOf(schema, "method"));
  return options.length > 0 ? options : ["POST"];
}

/** Every argument the tool declares, excluding the synthetic `method` field. */
function fieldsOf(schema: Record<string, unknown>): NdmspcTourToolField[] {
  const fields: NdmspcTourToolField[] = [];
  for (const [key, raw] of Object.entries(propertiesOf(schema))) {
    if (key === "method") continue;
    const property = asRecord(raw);
    const defaultValue = property?.["default"];
    fields.push({
      key,
      title: stringOf(property?.["title"]) ?? key,
      type: stringOf(property?.["type"]) ?? "",
      format: stringOf(property?.["format"]) ?? "",
      options: enumOf(property),
      defaultValue,
      hasDefault: defaultValue !== undefined,
    });
  }
  return fields;
}

/** The fixed values a property offers, from `enum` or an array's `items.enum`. */
function enumOf(property: Record<string, unknown> | undefined): string[] {
  if (property === undefined) return [];
  const direct = stringList(property["enum"]);
  if (direct.length > 0) return direct;
  return stringList(asRecord(property["items"])?.["enum"]);
}

/** A schema's `properties`, when it has them. */
function propertiesOf(schema: Record<string, unknown>): Record<string, unknown> {
  return asRecord(schema["properties"]) ?? {};
}

/** One named property of a schema, when it is declared. */
function propertyOf(
  schema: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  return asRecord(propertiesOf(schema)[key]);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The strings of an array value. */
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}
