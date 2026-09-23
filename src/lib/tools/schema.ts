/**
 * NDMSPC UI — tool argument helpers.
 *
 * Reading a tool's JSON Schema into a starting document, and rendering an
 * invoke's outcome. Shared by every tool panel, so the two views behave
 * identically.
 */

/**
 * Default arguments for a tool, from its schema: each property's own `default`,
 * or a type-appropriate placeholder.
 */
export function defaultArguments(inputSchema?: Record<string, unknown>): Record<string, unknown> {
  const properties =
    inputSchema !== undefined &&
    typeof inputSchema["properties"] === "object" &&
    inputSchema["properties"] !== null
      ? (inputSchema["properties"] as Record<string, unknown>)
      : {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    const property =
      typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    if (property["default"] !== undefined) {
      result[key] = property["default"];
      continue;
    }
    switch (property["type"]) {
      case "number":
      case "integer":
        result[key] = 0;
        break;
      case "boolean":
        result[key] = false;
        break;
      case "array":
        result[key] = [];
        break;
      case "object":
        result[key] = {};
        break;
      default:
        result[key] = "";
    }
  }
  return result;
}

/** Renders an invoke's reply payload for display. */
export function formatToolResult(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/** The message of an unknown thrown value. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}
