/**
 * The arithmetic behind the date and time picker: the two halves of a value, and the calendar the popover
 * draws. Plain local-time strings, so a tool reads exactly the `YYYY-MM-DDTHH:MM` its schema asked for.
 */
import { describe, expect, it } from "vitest";

import {
  datePart,
  monthCells,
  shiftMonth,
  shiftValue,
  timePart,
  today,
  withDate,
  withTime,
} from "./datetime";

describe("the halves of a value", () => {
  it("reads the date and the time apart", () => {
    expect(datePart("2026-11-10T19:05")).toBe("2026-11-10");
    expect(timePart("2026-11-10T19:05")).toBe("19:05");
    expect(datePart("")).toBe("");
    expect(timePart("2026-11-10")).toBe("");
  });

  it("keeps the other half when one is edited", () => {
    expect(withDate("2026-11-10T19:05", "2026-11-11")).toBe("2026-11-11T19:05");
    expect(withTime("2026-11-10T19:05", "08:30")).toBe("2026-11-10T08:30");
    // A half that was never set falls back to a usable one.
    expect(withDate("", "2026-11-10")).toBe("2026-11-10T00:00");
    // Today as the module means it — local time, not the UTC date a midnight test run would disagree with.
    expect(withTime("", "08:30")).toBe(`${today()}T08:30`);
    expect(withDate("", "")).toBe("");
  });

  it("moves a value back by a duration", () => {
    expect(shiftValue("2026-11-10T19:05", -300)).toBe("2026-11-10T19:00");
    expect(shiftValue("2026-11-10T00:05", -300)).toBe("2026-11-10T00:00");
    expect(shiftValue("2026-11-10T19:05", -86400)).toBe("2026-11-09T19:05");
    expect(shiftValue("", -300)).toBe("");
  });
});

describe("the calendar grid", () => {
  it("starts on Monday and pads to whole weeks", () => {
    // 2026-11-01 is a Sunday, so six blanks precede it Monday-first.
    const cells = monthCells("2026-11");
    expect(cells.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(cells[6]).toBe("2026-11-01");
    expect(cells.length % 7).toBe(0);
    expect(cells.filter((cell) => cell !== null)).toHaveLength(30);
  });

  it("moves months across the year", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});
