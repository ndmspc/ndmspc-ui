/**
 * The "blank pads" signal: picking a combination's first step in the Explorer empties the view, while the
 * room keeps what it drew (the Combinations panel can still materialize it). The signal is module-level
 * because the pane that picks is not a parent of the viewport that draws, so what is pinned here is the
 * contract: who hears it, for which session, and that a listener can stop.
 */
import { describe, expect, it } from "vitest";

import { clearPadsView, onClearPadsView } from "./padsView";

describe("clearPadsView", () => {
  it("tells every listener which session's pads go blank", () => {
    const heard: string[] = [];
    const off = onClearPadsView((session) => heard.push(session));

    clearPadsView("i1");
    clearPadsView("");

    expect(heard).toEqual(["i1", ""]);
    off();
  });

  it("stops telling a listener that unsubscribed", () => {
    const heard: string[] = [];
    const off = onClearPadsView((session) => heard.push(session));
    off();

    clearPadsView("i1");

    expect(heard).toEqual([]);
  });

  it("tells the listeners that joined, and not the ones that left", () => {
    const heard: string[] = [];
    const first = onClearPadsView((session) => heard.push(`first:${session}`));
    const second = onClearPadsView((session) => heard.push(`second:${session}`));

    clearPadsView("i2");
    first();
    clearPadsView("i3");
    second();

    expect(heard).toEqual(["first:i2", "second:i2", "second:i3"]);
  });
});
