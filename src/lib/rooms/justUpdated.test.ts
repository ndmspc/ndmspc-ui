import { describe, expect, it } from "vitest";

import { noteRoomUpdated, roomJustUpdatedTo } from "./justUpdated";

describe("roomJustUpdatedTo", () => {
  it("says nothing until a roll is noted", () => {
    noteRoomUpdated("");
    expect(roomJustUpdatedTo()).toBe("");
  });

  it("names the version a room was just rolled onto", () => {
    noteRoomUpdated("v1.4.0-rc35");
    expect(roomJustUpdatedTo()).toBe("v1.4.0-rc35");
  });

  it("stops saying it once the roll is old news", () => {
    // A room that was rolled and has since been up for a while is not "just updated": saying so would be
    // wrong, which is the whole reason this is not remembered forever.
    const at = 1_000_000;
    noteRoomUpdated("v1");
    // The note is stamped with the wall clock, so read it back relative to that stamp.
    const stamped = Date.now();
    expect(roomJustUpdatedTo(stamped + 60_000)).toBe("v1");
    expect(roomJustUpdatedTo(stamped + 11 * 60_000)).toBe("");
    expect(at).toBeLessThan(Date.now());
  });

  it("forgets the old note when a new roll is noted", () => {
    noteRoomUpdated("v1");
    noteRoomUpdated("v2");
    expect(roomJustUpdatedTo()).toBe("v2");
  });

  it("is forgotten when a roll is noted as none", () => {
    noteRoomUpdated("v1");
    noteRoomUpdated("");
    expect(roomJustUpdatedTo()).toBe("");
  });
});
