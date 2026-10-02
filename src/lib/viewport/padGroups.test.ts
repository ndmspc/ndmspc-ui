import { describe, expect, it } from "vitest";

import { groupPads, mergeGroupPads } from "./padGroups";
import type { PadGroups } from "./padGroups";

describe("per-group pad bookkeeping", () => {
  it("keeps each tool group's drawings apart", () => {
    const store: PadGroups = {};
    mergeGroupPads(store, "ngnt", { pad: "pad2", label: "Map" });
    mergeGroupPads(store, "browser", { pad: "pad1", label: "Tree" });
    // Switching to one group shows its own pads, not the other's.
    expect(groupPads(store, "ngnt")).toEqual([{ pad: "pad2", label: "Map" }]);
    expect(groupPads(store, "browser")).toEqual([{ pad: "pad1", label: "Tree" }]);
  });

  it("replaces the tab a re-draw draws again instead of stacking it", () => {
    const store: PadGroups = {};
    mergeGroupPads(store, "ngnt", { pad: "pad2", label: "Map", value: 1 });
    mergeGroupPads(store, "ngnt", { pad: "pad2", label: "Map", value: 2 });
    expect(groupPads(store, "ngnt")).toEqual([{ pad: "pad2", label: "Map", value: 2 }]);
  });

  it("keeps the order tabs first appeared in, whether they come one at a time or as a list", () => {
    const store: PadGroups = {};
    mergeGroupPads(store, "ngnt", [
      { pad: "pad2", label: "Top" },
      { pad: "pad2", label: "Deeper" },
    ]);
    mergeGroupPads(store, "ngnt", { pad: "pad2", label: "Top", value: 9 });
    expect(groupPads(store, "ngnt")).toEqual([
      { pad: "pad2", label: "Top", value: 9 },
      { pad: "pad2", label: "Deeper" },
    ]);
  });

  it("has nothing for a group that has not drawn yet", () => {
    expect(groupPads({}, "ngnt")).toEqual([]);
  });
});
