/**
 * The schema keywords the form reads beyond a field's type: `liveDefault` marks a field whose default is
 * the room's data (see `withLiveDefaults`), which is what lets a form start such a field over when the
 * answer behind it changes — the parameters beside a predicate, say.
 */
import { describe, expect, it } from "vitest";

import { liveDefaultsOf } from "./schema";

describe("liveDefaultsOf", () => {
  it("names the fields whose default is the room's data, with that default", () => {
    const schema = {
      type: "object",
      properties: {
        predicate: { type: "string", default: "alice/*/jobs" },
        parameters: { type: "array", liveDefault: true, default: ["cpu_usr"] },
      },
    };

    expect(liveDefaultsOf(schema)).toEqual({ parameters: ["cpu_usr"] });
  });

  it("names none when no field says its default is data", () => {
    expect(liveDefaultsOf({ properties: { file: { type: "string", default: "a.root" } } })).toEqual(
      {},
    );
  });

  it("survives a schema without properties", () => {
    expect(liveDefaultsOf({})).toEqual({});
    expect(liveDefaultsOf(undefined)).toEqual({});
  });
});
