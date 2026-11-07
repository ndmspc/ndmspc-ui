/**
 * NDMSPC UI — samples for the renderer catalogue.
 *
 * One object per built-in renderer, so `NdmspcRenderers` can draw each of them live instead of only
 * naming them. A renderer of your own may carry its own `sample` (see `./index`).
 */
import type { NdmspcRenderable } from "../types";

/** Some nested JSON, for the JSON renderer. */
export const JSON_SAMPLE: NdmspcRenderable = {
  kind: "json",
  value: {
    event: "payload",
    payload: { pad: "pad1", kind: "jsroot", label: "projection", options: { drawOpts: "colz" } },
  },
};

/** A few lines with levels, for the log renderer. */
export const LOG_SAMPLE: NdmspcRenderable = {
  kind: "log",
  value: [
    { level: "info", text: "a rendered object is a { kind, value } pair." },
    { level: "info", text: "the kind names the renderer that draws it." },
    { level: "warn", text: "an unclaimed kind says so, and lists what is registered." },
    { level: "debug", text: "add one with registerRenderer({ id, label, Component })." },
  ],
};

/**
 * A Gaussian as a server would send it: a `TBufferJSON` string of a `TH1D` (generated with
 * `jsroot.createHistogram`), which is what a tool that draws a projection carries.
 */
export const JSROOT_SAMPLE: NdmspcRenderable = {
  kind: "jsroot",
  value:
    '{"fUniqueID":0,"fBits":8,"fName":"demoGaus","fTitle":"Demo Gaussian;x;counts","_typename":"TH1D","fLineColor":602,"fLineStyle":1,"fLineWidth":1,"fFillColor":0,"fFillStyle":1001,"fMarkerColor":1,"fMarkerStyle":1,"fMarkerSize":1,"fNcells":26,"fXaxis":{"fUniqueID":0,"fBits":0,"fName":"","fTitle":"x","_typename":"TAxis","fNdivisions":510,"fAxisColor":1,"fLabelColor":1,"fLabelFont":42,"fLabelOffset":0.005,"fLabelSize":0.035,"fTickLength":0.03,"fTitleOffset":1,"fTitleSize":0.035,"fTitleColor":1,"fTitleFont":42,"fNbins":24,"fXmin":0,"fXmax":24,"fXbins":[],"fFirst":0,"fLast":0,"fBits2":0,"fTimeDisplay":false,"fTimeFormat":"","fLabels":null,"fModLabs":null},"fYaxis":{"fUniqueID":0,"fBits":0,"fName":"","fTitle":"counts","_typename":"TAxis","fNdivisions":510,"fAxisColor":1,"fLabelColor":1,"fLabelFont":42,"fLabelOffset":0.005,"fLabelSize":0.035,"fTickLength":0.03,"fTitleOffset":1,"fTitleSize":0.035,"fTitleColor":1,"fTitleFont":42,"fNbins":1,"fXmin":0,"fXmax":1,"fXbins":[],"fFirst":0,"fLast":0,"fBits2":0,"fTimeDisplay":false,"fTimeFormat":"","fLabels":null,"fModLabs":null},"fZaxis":{"fUniqueID":0,"fBits":0,"fName":"","fTitle":"","_typename":"TAxis","fNdivisions":510,"fAxisColor":1,"fLabelColor":1,"fLabelFont":42,"fLabelOffset":0.005,"fLabelSize":0.035,"fTickLength":0.03,"fTitleOffset":1,"fTitleSize":0.035,"fTitleColor":1,"fTitleFont":42,"fNbins":1,"fXmin":0,"fXmax":1,"fXbins":[],"fFirst":0,"fLast":0,"fBits2":0,"fTimeDisplay":false,"fTimeFormat":"","fLabels":null,"fModLabs":null},"fBarOffset":0,"fBarWidth":1000,"fEntries":482,"fTsumw":0,"fTsumw2":0,"fTsumwx":0,"fTsumwx2":0,"fMaximum":-1111,"fMinimum":-1111,"fNormFactor":0,"fContour":[],"fSumw2":[],"fOption":"","fFunctions":{"name":"TList","arr":[],"opt":[],"_typename":"TList"},"fBufferSize":0,"fBuffer":[],"fBinStatErrOpt":0,"fStatOverflows":2,"fArray":[0,0,0,1,2,4,8,14,22,33,44,54,59,59,54,44,33,22,14,8,4,2,1,0,0,0]}',
  handlers: {
    // A click reports where it happened; the caller decides what to do with it. The demo logs it.
    click: { type: "http", method: "PATCH", path: "demo/drill", payload: { level: 0 } },
  },
};

/** A short document, for the markdown renderer. */
export const MARKDOWN_SAMPLE: NdmspcRenderable = {
  kind: "markdown",
  value: [
    "# Markdown",
    "",
    "A rendered object is a `{ kind, value }` pair, and the **kind** names the renderer that draws it.",
    "",
    "- a pad holds tabs, a tab holds objects",
    "- an object's click becomes an action the host sends on",
    "- an object whose kind is unknown says so, and lists what is registered",
    "",
    "| renderer | what it draws |",
    "| --- | --- |",
    "| jsroot | a ROOT histogram |",
    "| markdown | this document |",
    "| mermaid | a diagram |",
    "",
    "> Raw HTML in the source is sanitized before it is shown.",
  ].join("\n"),
};

/** A small diagram, for the mermaid renderer. */
export const MERMAID_SAMPLE: NdmspcRenderable = {
  kind: "mermaid",
  value: [
    "graph LR",
    "  server[server] -->|payload| pad[pad1]",
    "  pad --> jsroot",
    "  pad --> markdown",
    "  pad --> mermaid",
  ].join("\n"),
};

/**
 * A ROOT file's directory/object tree, shaped the way `toolBrowser.C` sends it — for the `tree`
 * renderer. A leaf's click draws (an action); a folder expands to its children (a load action).
 */
export const TREE_SAMPLE: NdmspcRenderable = {
  kind: "tree",
  value: {
    root: "hsimple.root",
    nodes: [
      {
        id: "hpx",
        label: "hpx;1",
        detail: "TH1F",
        action: { type: "http", method: "POST", path: "rbrowser/draw", payload: { key: "hpx" } },
      },
      {
        id: "hpxpy",
        label: "hpxpy;1",
        detail: "TH2F",
        action: { type: "http", method: "POST", path: "rbrowser/draw", payload: { key: "hpxpy" } },
      },
      {
        id: "hprof",
        label: "hprof;1",
        detail: "TH1F",
        action: { type: "http", method: "POST", path: "rbrowser/draw", payload: { key: "hprof" } },
      },
      {
        id: "ntuple",
        label: "ntuple;1",
        detail: "TNtuple",
        expandable: true,
        loaded: true,
        action: { type: "http", method: "POST", path: "rbrowser/draw", payload: { key: "ntuple" } },
        loadAction: {
          type: "http",
          method: "POST",
          path: "rbrowser/ls",
          payload: { key: "ntuple" },
        },
        children: [
          { id: "ntuple/px", label: "px", detail: "px/F" },
          { id: "ntuple/py", label: "py", detail: "py/F" },
          { id: "ntuple/pz", label: "pz", detail: "pz/F" },
          { id: "ntuple/random", label: "random", detail: "random/F" },
          { id: "ntuple/i", label: "i", detail: "i/I" },
        ],
      },
    ],
  },
};

/** A TNamed — a name and a title, nothing jsroot can draw; for the name-and-title renderer. */
export const NAMED_SAMPLE: NdmspcRenderable = {
  kind: "jsroot",
  value: {
    _typename: "TNamed",
    fName: "example",
    fTitle: '{"axis":"pt","levels":[1,2,3]}',
  },
};
