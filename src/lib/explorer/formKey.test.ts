import { describe, expect, it } from "vitest";

import { formKey } from "./formKey";

const schema = (key: Record<string, unknown>) => ({
  type: "object",
  properties: { key, levels: { type: "array", default: [] } },
});

describe("formKey", () => {
  it("is stable while a tree's pick changes — that is the room's value, not a starting value", () => {
    const first = formKey(schema({ type: "string", format: "tree", default: "hpx" }));
    const second = formKey(schema({ type: "string", format: "tree", default: "hpxpy" }));
    expect(first).toBe(second);
  });

  it("still follows an ordinary default, so a form opened before the room answered is rebuilt", () => {
    const before = formKey({ properties: { file: { type: "string" } } });
    const after = formKey({ properties: { file: { type: "string", default: "a.root" } } });
    expect(before).not.toBe(after);
  });

  it("answers the same value for the same schema", () => {
    const one = schema({ type: "string", format: "select", default: "small" });
    expect(formKey(one)).toBe(formKey(one));
  });
});
