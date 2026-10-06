import { describe, expect, it } from "vitest";

import { memoryLevel, memoryPercent, memoryReading, memoryThresholdPercents } from "./memory";

describe("a room's memory level", () => {
  it("warns at 75% of the limit and is critical at 90%", () => {
    expect(memoryLevel(74, 100)).toBe("ok");
    expect(memoryLevel(75, 100)).toBe("warning");
    expect(memoryLevel(89, 100)).toBe("warning");
    expect(memoryLevel(90, 100)).toBe("critical");
    expect(memoryLevel(100, 100)).toBe("critical");
  });

  it("grades against the thresholds it is given", () => {
    expect(memoryLevel(80, 100, { warning: 0.8, critical: 0.95 })).toBe("warning");
    expect(memoryLevel(95, 100, { warning: 0.8, critical: 0.95 })).toBe("critical");
  });

  it("is ok when there is no limit to compare against", () => {
    // A server outside a container has no cgroup ceiling: nothing to warn about.
    expect(memoryLevel(500, null)).toBe("ok");
    expect(memoryLevel(500, 0)).toBe("ok");
    expect(memoryLevel(null, 100)).toBe("ok");
  });

  it("reports the percentage of the limit", () => {
    expect(memoryPercent(82, 100)).toBe(82);
    expect(memoryPercent(90, 100)).toBe(90);
    expect(memoryPercent(500, null)).toBeNull();
  });
});

describe("reading a heartbeat's memory", () => {
  const heartbeat = (system: Record<string, unknown> | null) => ({ system });

  it("grades what the heartbeat reports", () => {
    const reading = memoryReading(heartbeat({ mem_rss_kb: 280_000, mem_max_kb: 1_048_576 }), {
      warning: 0.25,
      critical: 0.5,
    });
    expect(reading).toEqual({
      level: "warning",
      percent: 27,
      rssKb: 280_000,
      maxKb: 1_048_576,
    });
  });

  it("is ok with no limit, no readings, or no heartbeat at all", () => {
    // A room without a profile has no ceiling; a heartbeat before the first `system` block has nothing.
    expect(memoryReading(heartbeat({ mem_rss_kb: 500 })).level).toBe("ok");
    expect(memoryReading(heartbeat({}))).toEqual({
      level: "ok",
      percent: null,
      rssKb: null,
      maxKb: null,
    });
    expect(memoryReading(null).level).toBe("ok");
  });

  it("reads the thresholds as whole percentages for wording", () => {
    expect(memoryThresholdPercents({ warning: 0.25, critical: 0.5 })).toEqual({
      warning: 25,
      critical: 50,
    });
  });
});
