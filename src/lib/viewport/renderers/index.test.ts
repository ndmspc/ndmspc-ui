import { describe, expect, it } from "vitest";

import { findRenderer } from "./index";
import { logStringOf } from "./logString";

describe("logStringOf", () => {
  it("reads an Ndmspc::NLogString, its text and its type", () => {
    expect(logStringOf({ _typename: "Ndmspc::NLogString", fString: "a\nb", fType: "md" })).toEqual({
      text: "a\nb",
      type: "md",
    });
  });

  it("reads an empty type as plain text", () => {
    expect(logStringOf({ _typename: "Ndmspc::NLogString", fString: "x" })?.type).toBe("txt");
    expect(logStringOf({ _typename: "Ndmspc::NLogString", fString: "x", fType: "  " })?.type).toBe(
      "txt",
    );
  });

  it("claims nothing else", () => {
    expect(logStringOf({ _typename: "TH1D", fString: "x" })).toBeNull();
    expect(logStringOf("text")).toBeNull();
    expect(logStringOf(null)).toBeNull();
    expect(logStringOf([{ _typename: "Ndmspc::NLogString" }])).toBeNull();
  });
});

describe("findRenderer", () => {
  it("claims an NLogString the room labelled jsroot", () => {
    const object = { kind: "jsroot", value: { _typename: "Ndmspc::NLogString", fString: "x" } };
    expect(findRenderer(object)?.id).toBe("logstring");
  });

  it("still answers a plain jsroot object by its kind", () => {
    expect(findRenderer({ kind: "jsroot", value: { _typename: "TH1D" } })?.id).toBe("jsroot");
  });

  it("answers a kind nobody claims with nothing", () => {
    expect(findRenderer({ kind: "nope", value: 1 })).toBeUndefined();
  });
});
