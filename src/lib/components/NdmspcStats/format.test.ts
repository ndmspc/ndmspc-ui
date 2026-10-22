import { describe, expect, it } from "vitest";

import { formatAge, formatBucket, formatCount, formatDuration } from "./format";

describe("usage statistics formatting", () => {
  it("reads durations at the scale they are looked at", () => {
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(605)).toBe("10m 05s");
    expect(formatDuration(3720)).toBe("1h 02m");
    expect(formatDuration(3 * 86400 + 2 * 3600)).toBe("3d 2h");
  });

  it("prints counts and ages plainly", () => {
    expect(formatCount(3.6)).toBe("4");
    expect(formatCount(Number.NaN)).toBe("—");
    expect(formatAge(1_700_000_000, 1_700_000_120)).toBe("2m ago");
    expect(formatAge(0)).toBe("—");
  });

  it("labels a bucket with its clock time or date", () => {
    expect(formatBucket(0, 3600)).toBe("");
    expect(formatBucket(1_700_000_000, 3600)).toMatch(/^\d{2}:\d{2}$/);
    expect(formatBucket(1_700_000_000, 86400)).toMatch(/\d/);
  });
});
