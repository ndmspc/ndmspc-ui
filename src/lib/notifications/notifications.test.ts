import { describe, expect, it, vi } from "vitest";

import { ndmspcToasts, notify } from "./notifications";

describe("notify", () => {
  it("maps the level to the toast type and announces failures urgently", () => {
    const spy = vi.spyOn(ndmspcToasts, "add");

    notify({ title: "reshape finished", level: "success" });
    notify({ title: "reshape failed", description: "boom", level: "error" });

    expect(spy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ type: "success", priority: "low" }),
    );
    expect(spy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ type: "error", priority: "high", description: "boom" }),
    );
    spy.mockRestore();
  });

  it("defaults to an info notice and drops an empty description", () => {
    const spy = vi.spyOn(ndmspcToasts, "add");

    notify({ title: "hello", description: "" });

    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ type: "info" }));
    expect(spy.mock.calls[0]?.[0]).not.toHaveProperty("description");
    spy.mockRestore();
  });
});
