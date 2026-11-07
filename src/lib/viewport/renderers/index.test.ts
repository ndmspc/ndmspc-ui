import { describe, expect, it } from "vitest";

import { findRenderer } from "./index";
import { logStringOf } from "./logString";
import { jsonValueOf, namedOf, nameTitleOf } from "./named";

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

describe("namedOf", () => {
  it("reads a TNamed's name and title", () => {
    expect(namedOf({ _typename: "TNamed", fName: "n", fTitle: "t" })).toEqual({
      type: "TNamed",
      name: "n",
      title: "t",
    });
  });

  it("reads a TBufferJSON string and trims the fields", () => {
    expect(namedOf('{"_typename":"TNamed","fName":" n ","fTitle":" t "}')).toEqual({
      type: "TNamed",
      name: "n",
      title: "t",
    });
  });

  it("claims nothing else", () => {
    expect(namedOf({ _typename: "TH1D", fName: "n" })).toBeNull();
    expect(namedOf("not json")).toBeNull();
    expect(namedOf(null)).toBeNull();
  });
});

describe("nameTitleOf", () => {
  it("reads the name and title of any object that carries them", () => {
    expect(nameTitleOf({ _typename: "TList", fName: "a", fTitle: "b" })).toEqual({
      name: "a",
      title: "b",
    });
  });

  it("answers nothing for an object without them", () => {
    expect(nameTitleOf({ _typename: "TH1D" })).toBeNull();
    expect(nameTitleOf(null)).toBeNull();
  });
});

describe("findRenderer for a TNamed", () => {
  it("claims a TNamed the room labelled jsroot", () => {
    const object = { kind: "jsroot", value: { _typename: "TNamed", fName: "n", fTitle: "t" } };
    expect(findRenderer(object)?.id).toBe("named");
  });
});

describe("jsonValueOf", () => {
  it("reads an object or an array", () => {
    expect(jsonValueOf('{"a":1}')).toEqual({ a: 1 });
    expect(jsonValueOf("[1,2]")).toEqual([1, 2]);
  });

  it("answers nothing for prose, a scalar or broken JSON", () => {
    expect(jsonValueOf("a plain title")).toBeNull();
    expect(jsonValueOf("123")).toBeNull();
    expect(jsonValueOf("{broken")).toBeNull();
  });
});
