import { describe, expect, it } from "vitest";

import type { NdmspcActivity } from "../../activity";
import { pickActivity } from "./pick";

function act(id: string): NdmspcActivity {
  return { id, label: `Tool · ${id}`, detail: "", describe: "", startedAt: 0 };
}

describe("pickActivity", () => {
  it("prefers the client's own operation", () => {
    const pick = pickActivity(
      { operations: [act("local")], active: act("local") },
      [act("remote")],
      new Set(),
    );
    expect(pick?.source).toBe("local");
    expect(pick?.activity.id).toBe("local");
  });

  it("falls back to the room's oldest when the client has none", () => {
    const pick = pickActivity({ operations: [], active: null }, [act("r1"), act("r2")], new Set());
    expect(pick?.source).toBe("remote");
    expect(pick?.activity.id).toBe("r1");
    expect(pick?.count).toBe(2);
  });

  it("hides a dismissed remote wait, and shows nothing when all are dismissed", () => {
    expect(pickActivity({ operations: [], active: null }, [act("r1")], new Set(["r1"]))).toBeNull();
  });
});
