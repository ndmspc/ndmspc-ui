import { describe, expect, it } from "vitest";

import { asConfig, parseConfig } from "./config";

describe("parseConfig", () => {
  it("reads a config file into the object it holds", () => {
    expect(parseConfig('{"v":1,"file":"x.root"}')).toEqual({ v: 1, file: "x.root" });
  });

  it("answers null for anything that is not a JSON object", () => {
    expect(parseConfig("not json at all")).toBeNull();
    expect(parseConfig("[1,2]")).toBeNull();
    expect(parseConfig('"a string"')).toBeNull();
    expect(parseConfig("null")).toBeNull();
    expect(parseConfig("")).toBeNull();
  });
});

describe("asConfig", () => {
  it("reads a configuration, keeping what it holds", () => {
    const config = asConfig({
      v: 1,
      file: "NSingleBinning01Gaus.root",
      profile: "small",
      steps: [
        { action: "ngnt/open", params: { file: "NSingleBinning01Gaus.root" } },
        { action: "ngnt/reshape", params: { levels: [[0], [1], [2]] } },
      ],
      view: { sessions: { i1: "ngnt 1" }, pads: { pad1: { tabs: ["i1"] } }, point: [1, 2, 3] },
    });

    expect(config).toEqual({
      v: 1,
      file: "NSingleBinning01Gaus.root",
      profile: "small",
      steps: [
        { action: "ngnt/open", params: { file: "NSingleBinning01Gaus.root" } },
        { action: "ngnt/reshape", params: { levels: [[0], [1], [2]] } },
      ],
      view: { sessions: { i1: "ngnt 1" }, pads: { pad1: { tabs: ["i1"] } }, point: [1, 2, 3] },
    });
  });

  it("is only a version when a room has nothing set up", () => {
    expect(asConfig({ v: 1 })).toEqual({ v: 1 });
  });

  it("refuses what is not a configuration", () => {
    // A room document from room/backup says `version`, not `v`, and names rooms: it is not a config.
    expect(asConfig({ version: 1, rooms: [{ room: "alice-mine" }] })).toBeNull();
    expect(asConfig({ v: "1" })).toBeNull();
    expect(asConfig({ file: "x.root" })).toBeNull();
    expect(asConfig({})).toBeNull();
    expect(asConfig(null)).toBeNull();
  });

  it("keeps only the steps that name a tool, and drops an absent view", () => {
    const config = asConfig({
      v: 1,
      steps: [{ action: "ngnt/open" }, { params: { file: "x.root" } }, "nonsense", { action: "" }],
      view: {},
    });
    expect(config).toEqual({ v: 1, steps: [{ action: "ngnt/open" }] });
  });

  it("keeps the parts of the view that are there", () => {
    expect(asConfig({ v: 1, view: { point: [1, 2] } })).toEqual({ v: 1, view: { point: [1, 2] } });
    expect(asConfig({ v: 1, view: { sessions: {}, pads: {}, point: [] } })).toEqual({ v: 1 });
  });
});
