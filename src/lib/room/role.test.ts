import { describe, expect, it } from "vitest";

import { wsRoleOf } from "./handlers";

describe("wsRoleOf", () => {
  it("reads the owner and guest roles a frame carries", () => {
    expect(wsRoleOf({ role: "owner" })).toBe("owner");
    expect(wsRoleOf({ role: "guest" })).toBe("guest");
  });

  it("is null when the frame names no role (or an unknown one)", () => {
    expect(wsRoleOf({})).toBeNull();
    expect(wsRoleOf({ role: "other" })).toBeNull();
    expect(wsRoleOf({ role: 1 })).toBeNull();
  });
});
