import { describe, expect, it } from "vitest";

import { groupOfAction, shownGroupOf } from "./group";

const groups = [{ name: "ngnt" }, { name: "schema" }];

describe("groupOfAction", () => {
  it("takes the name before the slash", () => {
    expect(groupOfAction("ngnt/reshape")).toBe("ngnt");
  });

  it("reads a tool name's form too, so neither spelling blanks the tree", () => {
    // A node's action is the server's handler key (`ngnt/reshape`); a tool name is that key with `_`
    // (`ngnt_reshape`). Both must name the same group, or no root matches the group being shown.
    expect(groupOfAction("ngnt_reshape")).toBe("ngnt");
  });

  it("is empty for a key that names no group", () => {
    expect(groupOfAction("health")).toBe("");
    expect(groupOfAction("")).toBe("");
  });
});

describe("shownGroupOf", () => {
  it("shows the caller's choice when it names a declared group", () => {
    expect(shownGroupOf(groups, { explicit: "schema" })).toBe("schema");
  });

  it("ignores a choice the room does not declare, rather than blanking the view", () => {
    expect(shownGroupOf(groups, { explicit: "gone" })).toBe("ngnt");
  });

  it("falls back to the first group offered", () => {
    expect(shownGroupOf(groups)).toBe("ngnt");
    expect(shownGroupOf(groups, { explicit: "" })).toBe("ngnt");
    expect(shownGroupOf(groups, { explicit: null })).toBe("ngnt");
  });

  it("is empty when the room declares no group at all", () => {
    expect(shownGroupOf([])).toBe("");
    expect(shownGroupOf([], { explicit: "ngnt" })).toBe("");
  });
});
