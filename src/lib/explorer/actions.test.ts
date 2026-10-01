import { describe, expect, it } from "vitest";

import { withLiveDefaults } from "./actions";

describe("folding the live workspace into a tool's schema", () => {
  it("brings the options a form needs, not only the default", () => {
    // A schema fetched before the action first ran: the select has nothing to offer.
    const declared = {
      properties: { binningName: { type: "string", format: "select", title: "Binning" } },
    };
    const live = {
      properties: {
        binningName: { type: "string", format: "select", enum: ["pt", "y"], default: "pt" },
      },
    };

    expect(withLiveDefaults(declared, live)).toEqual({
      properties: {
        binningName: {
          type: "string",
          format: "select",
          title: "Binning",
          enum: ["pt", "y"],
          default: "pt",
        },
      },
    });
  });

  it("carries `items` for a multi-select, and leaves the declaration's own words alone", () => {
    const declared = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          description: "Parameters to draw spectra for (0 = all).",
        },
      },
    };
    const live = {
      properties: {
        parameters: {
          type: "array",
          format: "multiselect",
          items: { type: "string", enum: ["phi"] },
        },
      },
    };

    expect(withLiveDefaults(declared, live)?.properties).toEqual({
      parameters: {
        type: "array",
        format: "multiselect",
        description: "Parameters to draw spectra for (0 = all).",
        items: { type: "string", enum: ["phi"] },
      },
    });
  });

  it("leaves a property the declaration does not have untouched when the workspace says nothing", () => {
    const declared = { properties: { file: { type: "string" } } };
    expect(withLiveDefaults(declared, { properties: { reshape: { enum: ["a"] } } })).toEqual({
      properties: { file: { type: "string" }, reshape: { enum: ["a"] } },
    });
    expect(withLiveDefaults(undefined, { properties: {} })).toBeUndefined();
  });
});
