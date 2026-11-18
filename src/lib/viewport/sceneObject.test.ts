import { describe, expect, it } from "vitest";

import {
  sceneExportName,
  sceneExportObject,
  sceneIsNested,
  sceneNested,
  sceneTree,
  sceneTreeLevels,
} from "./sceneObject";

describe("the object a pad hands to the 3D scene", () => {
  it("prefers the nested payload when the server sent one", () => {
    const root = {
      _typename: "TH2D",
      fName: "h",
      nested: { _typename: "TH2D", fName: "h", fArray: [1] },
    };
    expect(sceneExportObject(root)).toEqual(root.nested);
  });

  it("unwraps a TList and the object inside it", () => {
    const histogram = { _typename: "TH1D", fName: "hpx" };
    expect(sceneExportObject({ _typename: "TList", arr: [histogram] })).toEqual(histogram);
  });

  it("reads a value that arrived as JSON text", () => {
    const histogram = { _typename: "TH2D", fName: "h", nested: { fArray: [2, 3] } };
    expect(sceneExportObject(JSON.stringify({ _typename: "TList", arr: [histogram] }))).toEqual({
      fArray: [2, 3],
    });
  });

  it("holds nothing for a pad with no object", () => {
    expect(sceneExportObject(undefined)).toBeUndefined();
    expect(sceneExportObject("not json")).toBeUndefined();
    expect(sceneExportObject(null)).toBeNull();
  });

  it("names the file after the object, or the pad", () => {
    expect(sceneExportName({ fName: "axis1-pt-axis2-ce" }, "pad1")).toBe("axis1-pt-axis2-ce");
    expect(sceneExportName({ fName: "a b/c" }, "pad1")).toBe("a_b_c");
    expect(sceneExportName({}, "pad1")).toBe("pad1");
    expect(sceneExportName(undefined, "pad1")).toBe("pad1");
  });
});

describe("whether a pad's export is a nested drawing", () => {
  // Children make the hierarchy, and the parameter arrays make the readings — both are what NDMVR draws and
  // JSROOT does not, so either one is enough.
  it("takes a tree with children", () => {
    expect(sceneIsNested({ children: { content: [{}, {}] } })).toBe(true);
  });

  it("takes a single level that carries parameter arrays", () => {
    expect(sceneIsNested({ fArray: [0, 1, 0], fArrays: { meanFit: { values: [1] } } })).toBe(true);
  });

  it("takes one with both", () => {
    expect(sceneIsNested({ children: { content: [] }, fArrays: {} })).toBe(true);
  });

  it("takes neither from a plain histogram", () => {
    expect(sceneIsNested({ _typename: "TH2D", fArray: [0, 1, 0] })).toBe(false);
    expect(sceneIsNested({ children: null, fArrays: null })).toBe(false);
    expect(sceneIsNested(undefined)).toBe(false);
  });
});

describe("how many levels a nested export holds", () => {
  const node = (children?: unknown[]) => ({
    _typename: "TH2D",
    ...(children === undefined ? {} : { children: { content: children } }),
  });

  it("counts the root of a tree with no children", () => {
    expect(sceneTreeLevels(node())).toBe(1);
  });

  it("counts a chain", () => {
    expect(sceneTreeLevels(node([node([node()]), node()]))).toBe(3);
  });

  it("follows the deepest branch, not the first one", () => {
    expect(sceneTreeLevels(node([node(), node([node([node()])])]))).toBe(4);
  });

  it("holds nothing for a value that is not a tree", () => {
    expect(sceneTreeLevels(undefined)).toBe(0);
    expect(sceneTreeLevels(null)).toBe(0);
    expect(sceneTreeLevels("not json")).toBe(0);
  });
});

describe("the tree a pad carries, as opposed to one of its layers", () => {
  // The scene is built from the tree, and only the map's first layer carries it: a layer's value has no
  // `nested`, and telling the two apart is what keeps the 3D view the same whichever tab is showing.
  it("finds the nested export of a value that carries one", () => {
    const nested = { _typename: "TH3D", fName: "tree", fArrays: { meanFit: { values: [1] } } };
    expect(sceneNested({ _typename: "TH3D", fName: "layer", nested })).toEqual(nested);
  });

  it("finds it through the TList a pad may carry and through JSON text", () => {
    const nested = { _typename: "TH2D", fName: "tree" };
    expect(
      sceneNested(JSON.stringify({ _typename: "TList", arr: [{ _typename: "TH2D", nested }] })),
    ).toEqual(nested);
  });

  it("carries what the drawing is of, so a viewer can open on it", () => {
    // `content` names the quantity the cells hold (`id`, or one of the tree's parameters): ndmvr keeps its own
    // array selection and would otherwise show the entry ids.
    expect(sceneTree({ _typename: "TH2D", nested: { fName: "tree" }, content: "meanFit" })).toEqual(
      {
        nested: { fName: "tree" },
        content: "meanFit",
        errors: false,
      },
    );
    expect(sceneTree({ _typename: "TH2D", nested: { fName: "tree" } })?.content).toBeUndefined();
    // A layer names no tree, even if something else gave it a `content`.
    expect(sceneTree({ _typename: "TH2D", content: "meanFit" })).toBeUndefined();
  });

  it("names the tree, so a redraw of it can be told from a new one", () => {
    // `generation` is the reshape that built the tree: unchanged by the map's own fields or a drill, bumped by a
    // new reshape. A viewer compares it before rebuilding its scene.
    const drawn = { _typename: "TH2D", nested: {}, content: "meanFit", generation: 7 };
    expect(sceneTree(drawn)?.generation).toBe(7);
    expect(sceneTree({ nested: {}, content: "meanFit" })?.generation).toBeUndefined();
    expect(sceneTree({ nested: {}, generation: "7" })?.generation).toBeUndefined();
  });

  it("says whether the cells are the errors, so the scene scales by the same thing", () => {
    const drawn = {
      _typename: "TH2D",
      nested: { fName: "tree" },
      content: "meanFit",
      errors: true,
    };
    expect(sceneTree(drawn)?.errors).toBe(true);
    // Only a real `true` counts: a viewer must not scale by the error because a field was spelled differently.
    expect(sceneTree({ nested: {}, content: "meanFit", errors: "yes" })?.errors).toBe(false);
    expect(sceneTree({ nested: {}, content: "meanFit" })?.errors).toBe(false);
  });

  it("holds nothing for a layer, which is a plain histogram", () => {
    expect(sceneNested({ _typename: "TH2D", fName: "layer", fArray: [0, 1] })).toBeUndefined();
    expect(sceneNested(undefined)).toBeUndefined();
    expect(sceneNested("not json")).toBeUndefined();
    expect(sceneNested(null)).toBeUndefined();
  });
});
