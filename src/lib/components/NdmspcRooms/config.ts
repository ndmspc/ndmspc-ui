/**
 * NDMSPC UI — reading a room configuration.
 *
 * A configuration is what `room_config` answers and `room_import` takes: the file a room opened, the
 * steps that were run, the size it was created at, and what was on screen. Nothing in it is about the
 * room it came from — no id, no owner, no link — which is what makes it something to hand to somebody
 * else. These are the reads a dialog makes before anything runs, kept apart from the dialogs because
 * they are the part worth testing on its own.
 */
import type { NdmspcRoomConfig, NdmspcRoomConfigStep } from "../../rooms/types";

/** A JSON object read out of a config file, or `null` when the text does not hold one. */
export function parseConfig(text: string): Record<string, unknown> | null {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return asObject(parsed);
}

/**
 * A configuration read out of what a file held, or `null` when it is not one.
 *
 * A configuration says what version it is (`v`); a room document, a stray object or a file from
 * something else does not. Everything else in it is optional — a room nobody has done anything in has
 * a configuration that is only its version.
 */
export function asConfig(value: Record<string, unknown> | null): NdmspcRoomConfig | null {
  if (value === null) return null;
  const version = value["v"];
  if (typeof version !== "number") return null;

  const config: NdmspcRoomConfig = { v: version };
  const file = textOf(value["file"]);
  if (file !== "") config.file = file;
  const profile = textOf(value["profile"]);
  if (profile !== "") config.profile = profile;

  const steps = stepsOf(value["steps"]);
  if (steps.length > 0) config.steps = steps;

  const view = viewOf(value["view"]);
  if (view !== undefined) config.view = view;
  return config;
}

/** The steps a configuration holds, each read as the tool it runs and what to run it with. */
function stepsOf(value: unknown): NdmspcRoomConfigStep[] {
  const steps: NdmspcRoomConfigStep[] = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const step = asObject(entry);
    const action = step === null ? "" : textOf(step["action"]);
    if (action === "") continue;
    const params = asObject(step?.["params"]);
    steps.push(params === null ? { action } : { action, params });
  }
  return steps;
}

/** What was on screen, or `undefined` when a configuration carries none of it. */
function viewOf(value: unknown): NdmspcRoomConfig["view"] {
  const view = asObject(value);
  if (view === null) return undefined;

  const kept: NonNullable<NdmspcRoomConfig["view"]> = {};
  const sessions = asObject(view["sessions"]);
  if (sessions !== null && Object.keys(sessions).length > 0) {
    kept.sessions = sessions as Record<string, string>;
  }
  const pads = asObject(view["pads"]);
  if (pads !== null && Object.keys(pads).length > 0) kept.pads = pads;
  const point = view["point"];
  if (Array.isArray(point) && point.length > 0) kept.point = point;
  return Object.keys(kept).length > 0 ? kept : undefined;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
