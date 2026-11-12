/**
 * The generic tree model: reading a tool's tree value, and flattening it for drawing.
 */
import { describe, expect, it } from "vitest";

import {
  allOpen,
  defaultOpenIds,
  isExpandable,
  nodeShape,
  nodesOf,
  readTree,
  togglePick,
  visibleRows,
} from "./model";

/** A small tree: a root folder holding a leaf and a folder with one leaf. */
const TREE = {
  root: "hsimple.root",
  nodes: [
    {
      id: "hpx",
      label: "hpx;1",
      detail: "TH1F",
      action: {
        type: "http",
        method: "POST",
        path: "ndmspc/rbrowser/draw",
        payload: { path: "hpx" },
      },
    },
    {
      id: "ntuple",
      label: "ntuple;1",
      detail: "TNtuple",
      expandable: true,
      loaded: true,
      action: { type: "http", method: "POST", path: "ndmspc/rbrowser/ls" },
      children: [{ id: "ntuple/px", label: "px", detail: "px/F" }],
    },
  ],
};

describe("readTree", () => {
  it("reads the { root, nodes } wrapper", () => {
    const tree = readTree(TREE);
    expect(tree?.root).toBe("hsimple.root");
    expect(tree?.nodes).toHaveLength(2);
    expect(tree?.nodes[0]?.id).toBe("hpx");
    expect(tree?.nodes[0]?.action?.path).toBe("ndmspc/rbrowser/draw");
    expect(tree?.nodes[1]?.children?.[0]?.label).toBe("px");
  });

  it("reads a bare node array (a field's `nodes`)", () => {
    expect(readTree(TREE.nodes)?.nodes).toHaveLength(2);
  });

  it("rejects anything that is not a tree", () => {
    expect(readTree(undefined)).toBeUndefined();
    expect(readTree("nope")).toBeUndefined();
    expect(readTree({})).toBeUndefined();
    expect(readTree({ nodes: "not an array" })).toBeUndefined();
  });

  it("drops nodes without an id, and keeps the rest", () => {
    const tree = readTree({
      nodes: [{ nope: 1 }, TREE.nodes[0], { id: "hprof", label: "hprof;1" }],
    });
    expect(tree?.nodes.map((node) => node.id)).toEqual(["hpx", "hprof"]);
  });

  it("falls back to the id when a node has no label", () => {
    expect(readTree({ nodes: [{ id: "hprof" }] })?.nodes[0]?.label).toBe("hprof");
  });

  it("ignores an action that is not the http shape the viewport carries out", () => {
    const tree = readTree({
      nodes: [{ id: "x", label: "x", action: { path: "ndmspc/rbrowser/draw" } }],
    });
    expect(tree?.nodes[0]?.action).toBeUndefined();
  });

  it("carries the `root` flag a tool marks on an action that starts its own combination", () => {
    const tree = readTree({
      nodes: [
        {
          id: "ngnt",
          label: "ngnt;1",
          action: {
            type: "http",
            method: "POST",
            path: "ndmspc/ngnt/open",
            payload: { file: "f.root" },
            root: true,
          },
        },
      ],
    });
    expect(tree?.nodes[0]?.action?.root).toBe(true);
    // A plain action carries no flag.
    expect(readTree(TREE)?.nodes[0]?.action?.root).toBeUndefined();
  });

  it("reads a node's badge — a label and the action a click on it carries out", () => {
    const tree = readTree({
      nodes: [
        {
          id: "ngnt",
          label: "ngnt;1",
          expandable: true,
          action: { type: "http", method: "POST", path: "ndmspc/rbrowser/draw" },
          badge: {
            label: "ngnt",
            action: {
              type: "http",
              method: "POST",
              path: "ndmspc/ngnt/open",
              payload: { file: "f.root" },
              root: true,
            },
          },
        },
      ],
    });
    expect(tree?.nodes[0]?.badge?.label).toBe("ngnt");
    expect(tree?.nodes[0]?.badge?.action.path).toBe("ndmspc/ngnt/open");
    expect(tree?.nodes[0]?.badge?.action.root).toBe(true);
  });

  it("drops a badge with no label or no action, and leaves plain nodes without one", () => {
    const badgeOf = (badge: unknown) => readTree({ nodes: [{ id: "a", label: "a", badge }] });
    expect(badgeOf({ label: "x" })?.nodes[0]?.badge).toBeUndefined();
    expect(
      badgeOf({ action: { type: "http", method: "POST", path: "p" } })?.nodes[0]?.badge,
    ).toBeUndefined();
    expect(readTree(TREE)?.nodes[0]?.badge).toBeUndefined();
  });
});

describe("nodesOf", () => {
  it("prefers the property's own `nodes`", () => {
    expect(nodesOf({ nodes: TREE.nodes }).map((node) => node.id)).toEqual(["hpx", "ntuple"]);
  });

  it("falls back to a bare `items` array", () => {
    expect(nodesOf({ items: [{ id: "a", label: "a" }] }).map((node) => node.id)).toEqual(["a"]);
  });

  it("returns nothing when there is no tree", () => {
    expect(nodesOf({ type: "string", format: "tree" })).toEqual([]);
  });
});

describe("visibleRows", () => {
  it("shows the top level and hides a closed node's children", () => {
    const tree = readTree(TREE)!;
    expect(visibleRows(tree, new Set()).map((row) => row.node.id)).toEqual(["hpx", "ntuple"]);
  });

  it("shows an open node's children, indented", () => {
    const tree = readTree(TREE)!;
    const rows = visibleRows(tree, new Set(["ntuple"]));
    expect(rows.map((row) => row.node.id)).toEqual(["hpx", "ntuple", "ntuple/px"]);
    expect(rows.find((row) => row.node.id === "ntuple/px")?.depth).toBe(1);
  });
});

describe("defaultOpenIds", () => {
  it("opens every node that already has children", () => {
    expect([...defaultOpenIds(readTree(TREE)!)]).toEqual(["ntuple"]);
  });
});

describe("nodeShape", () => {
  it("is the top-level ids, so a folder's children arriving is the same tree", () => {
    const before = readTree(TREE)!.nodes;
    const after = before.map((node) =>
      node.id === "ntuple" ? { ...node, children: [{ id: "late", label: "late" }] } : node,
    );
    expect(nodeShape(after)).toBe(nodeShape(before));
  });

  it("differs between two listings, so another file starts from its own shape", () => {
    expect(nodeShape(readTree(TREE)!.nodes)).not.toBe(nodeShape([{ id: "other", label: "other" }]));
  });
});

describe("a republished tree", () => {
  it("keeps a folder expandable after its children are dropped, so they can be loaded again", () => {
    // What a schema looks like after the connection is reopened: the folder is listed, its children are
    // not. Nothing seeds it open, but an expansion remembered from the previous tree still names it —
    // which is why the component treats "open but childless" as a folder to load, not one to close.
    const reopened = readTree({
      nodes: [
        {
          id: "ntuple",
          label: "ntuple;1",
          expandable: true,
          loadAction: { type: "http", method: "POST", path: "ndmspc/mlctl/expand" },
        },
      ],
    })!;
    expect(defaultOpenIds(reopened).size).toBe(0);
    expect(isExpandable(reopened.nodes[0]!)).toBe(true);
    expect(reopened.nodes[0]?.loadAction?.path).toBe("ndmspc/mlctl/expand");
  });
});

describe("isExpandable", () => {
  it("is true when a node says so, or already has children", () => {
    const tree = readTree(TREE)!;
    expect(isExpandable(tree.nodes[0]!)).toBe(false);
    expect(isExpandable(tree.nodes[1]!)).toBe(true);
    expect(isExpandable({ id: "d", label: "d", expandable: true })).toBe(true);
  });
});

describe("allOpen", () => {
  it("is true only when every node with children is open", () => {
    const tree = readTree(TREE)!;
    expect(allOpen(tree, new Set(["ntuple"]))).toBe(true);
    expect(allOpen(tree, new Set())).toBe(false);
  });

  it("is false for a tree with nothing to open, so no control is shown", () => {
    expect(allOpen({ nodes: [{ id: "a", label: "a" }] }, new Set())).toBe(false);
  });
});

describe("togglePick", () => {
  it("adds an id that was not picked, keeping the order", () => {
    expect(togglePick([], "a")).toEqual(["a"]);
    expect(togglePick(["a"], "b")).toEqual(["a", "b"]);
  });

  it("removes an id that was picked, leaving the others in order", () => {
    expect(togglePick(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });

  it("never stores an id twice", () => {
    expect(togglePick(["a"], "a")).toEqual([]);
    expect(togglePick(togglePick(["a"], "b"), "b")).toEqual(["a"]);
  });
});
