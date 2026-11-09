import { describe, expect, it } from "vitest";

import { sceneExportName, sceneExportObject } from "./sceneObject";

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
