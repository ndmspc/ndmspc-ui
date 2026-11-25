import { describe, expect, it } from "vitest";

import { toolsViewFromEnv } from "./serviceList";

describe("toolsViewFromEnv", () => {
  it("accepts the three views and trims/cases them", () => {
    expect(toolsViewFromEnv("explorer")).toBe("explorer");
    expect(toolsViewFromEnv(" group ")).toBe("group");
    expect(toolsViewFromEnv("MCP")).toBe("mcp");
  });

  it("leaves the default (explorer) to the library for anything else", () => {
    expect(toolsViewFromEnv(undefined)).toBeUndefined();
    expect(toolsViewFromEnv("")).toBeUndefined();
    expect(toolsViewFromEnv("tools")).toBeUndefined();
  });
});
