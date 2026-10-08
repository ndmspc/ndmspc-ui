import { describe, expect, it } from "vitest";

import type { NdmspcMcpTool } from "../mcp";
import { UNGROUPED_LABEL } from "../tools";
import { tourCatalogue } from "./catalogue";

const TOOLS: NdmspcMcpTool[] = [
  {
    name: "ngnt_open",
    title: "Open",
    description: "Open or close a file.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", title: "File", default: "a.root" },
        method: { type: "string", enum: ["GET", "POST", "DELETE"], default: "POST" },
      },
    },
  },
  {
    name: "ngnt_reshape",
    description: "Reshape the tree.",
    inputSchema: { type: "object", properties: { method: { type: "string", enum: ["POST"] } } },
    dependsOn: ["ngnt/open"],
  },
  {
    name: "health",
    description: "Report health.",
    inputSchema: { type: "object", properties: {} },
    runButton: false,
  },
];

describe("tour catalogue", () => {
  it("groups tools and leaves the ungrouped bucket last", () => {
    const groups = tourCatalogue(TOOLS);
    expect(groups.map((group) => group.name)).toEqual(["ngnt", ""]);
    expect(groups.map((group) => group.label)).toEqual(["ngnt", UNGROUPED_LABEL]);
    expect(groups[0]!.tools.map((tool) => tool.action)).toEqual(["open", "reshape"]);
  });

  it("keeps the server's own words and the dependency it declares", () => {
    const open = tourCatalogue(TOOLS)[0]!.tools[0]!;
    expect(open.name).toBe("ngnt_open");
    expect(open.title).toBe("Open");
    expect(open.description).toBe("Open or close a file.");
    expect(open.methods).toEqual(["GET", "POST", "DELETE"]);
    expect(open.dependsOn).toEqual([]);

    const reshape = tourCatalogue(TOOLS)[0]!.tools[1]!;
    expect(reshape.dependsOn).toEqual(["ngnt/open"]);
  });

  it("lists arguments from the schema, excluding the synthetic method field", () => {
    const open = tourCatalogue(TOOLS)[0]!.tools[0]!;
    expect(open.fields.map((field) => field.key)).toEqual(["file"]);
    const file = open.fields[0]!;
    expect(file.title).toBe("File");
    expect(file.type).toBe("string");
    expect(file.hasDefault).toBe(true);
    expect(file.defaultValue).toBe("a.root");
  });

  it("marks a tool that works through its own form as internal", () => {
    const health = tourCatalogue(TOOLS)[1]!.tools[0]!;
    expect(health.internal).toBe(true);
    expect(health.methods).toEqual(["POST"]);
  });

  it("reads a fixed value set from items.enum", () => {
    const [group] = tourCatalogue([
      {
        name: "ngnt_spectra",
        description: "",
        inputSchema: {
          type: "object",
          properties: { parameters: { type: "array", items: { enum: ["phi", "eta"] } } },
        },
      },
    ]);
    expect(group!.tools[0]!.fields[0]!.options).toEqual(["phi", "eta"]);
  });
});
