/**
 * NDMSPC UI — a room's memory level.
 *
 * The heartbeat reports the process' resident memory (`system.mem_rss_kb`) and, inside a container, the
 * memory it may use (`system.mem_max_kb`, the cgroup's limit). This maps the two to a level a view
 * colours by: warning at ¾ of the limit, critical at 9/10. With no limit to compare against — a server
 * running outside a container — it is always `ok`.
 *
 * The two thresholds are a deployment's to set: `VITE_NDMSPC_MEMORY_WARNING` and
 * `VITE_NDMSPC_MEMORY_CRITICAL` (a percentage like `80`, or a fraction like `0.8`), else 75 and 90.
 */
import { env } from "../utils/runtimeEnv";

/** The three levels a memory reading can be shown at. */
export type NdmspcMemoryLevel = "ok" | "warning" | "critical";

/** The two fractions of the limit a reading is graded against. */
export interface NdmspcMemoryThresholds {
  /** Fraction at which the level turns `warning`. */
  warning: number;
  /** Fraction at which the level turns `critical`. */
  critical: number;
}

/** The default thresholds: warning at 75% of the limit, critical at 90%. */
export const DEFAULT_MEMORY_THRESHOLDS: NdmspcMemoryThresholds = { warning: 0.75, critical: 0.9 };

/** Default warning fraction (kept as a named constant for callers that want it). */
export const MEMORY_WARNING_RATIO = DEFAULT_MEMORY_THRESHOLDS.warning;
/** Default critical fraction. */
export const MEMORY_CRITICAL_RATIO = DEFAULT_MEMORY_THRESHOLDS.critical;

/** A threshold a deployment set: a percentage (`80`) or a fraction (`0.8`); else the fallback. */
function ratioFromEnv(key: string, fallback: number): number {
  const raw = env(key);
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  const ratio = value < 1 ? value : value / 100;
  return ratio > 0 && ratio < 1 ? ratio : fallback;
}

/** The thresholds the deployment set (`VITE_NDMSPC_MEMORY_WARNING` / `_CRITICAL`), else the defaults. */
export function memoryThresholdsFromEnv(): NdmspcMemoryThresholds {
  return {
    warning: ratioFromEnv("VITE_NDMSPC_MEMORY_WARNING", DEFAULT_MEMORY_THRESHOLDS.warning),
    critical: ratioFromEnv("VITE_NDMSPC_MEMORY_CRITICAL", DEFAULT_MEMORY_THRESHOLDS.critical),
  };
}

/** Resident memory as a fraction of the limit, or null when there is no limit to compare against. */
export function memoryRatio(rssKb: number | null, maxKb: number | null): number | null {
  if (rssKb === null || maxKb === null || maxKb <= 0 || !Number.isFinite(rssKb / maxKb))
    return null;
  return rssKb / maxKb;
}

/**
 * The level for a reading: `warning` at the warning fraction of the limit, `critical` at the critical
 * one, else `ok`.
 */
export function memoryLevel(
  rssKb: number | null,
  maxKb: number | null,
  thresholds: NdmspcMemoryThresholds = DEFAULT_MEMORY_THRESHOLDS,
): NdmspcMemoryLevel {
  const ratio = memoryRatio(rssKb, maxKb);
  if (ratio === null) return "ok";
  if (ratio >= thresholds.critical) return "critical";
  if (ratio >= thresholds.warning) return "warning";
  return "ok";
}

/** The percentage of the limit in use, rounded (e.g. `82`), or null when there is no limit. */
export function memoryPercent(rssKb: number | null, maxKb: number | null): number | null {
  const ratio = memoryRatio(rssKb, maxKb);
  return ratio === null ? null : Math.round(ratio * 100);
}

/** What a heartbeat says about the room's memory, graded. */
export interface NdmspcMemoryReading {
  /** The level to colour by. */
  level: NdmspcMemoryLevel;
  /** Percentage of the limit in use, rounded, or null when there is none to compare against. */
  percent: number | null;
  /** Resident memory in kB, or null when the heartbeat reports none. */
  rssKb: number | null;
  /** The limit in kB, or null when nothing limits the process. */
  maxKb: number | null;
}

/** A heartbeat's `system` block, or an empty object when it carries none. */
function systemOf(heartbeat: Record<string, unknown> | null): Record<string, unknown> {
  const system = heartbeat?.["system"];
  return typeof system === "object" && system !== null && !Array.isArray(system)
    ? (system as Record<string, unknown>)
    : {};
}

/** A heartbeat field as a finite number, or null. */
function readingOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Read a heartbeat's memory and grade it — the one interpreter of a reading, so every surface that
 * shows it (the server info panel, the room's warning chip) agrees. A limit the heartbeat does not
 * report (`0`, absent) leaves the reading `ok`: there is nothing to be a fraction of.
 */
export function memoryReading(
  heartbeat: Record<string, unknown> | null,
  thresholds: NdmspcMemoryThresholds = memoryThresholdsFromEnv(),
): NdmspcMemoryReading {
  const system = systemOf(heartbeat);
  const rssKb = readingOf(system["mem_rss_kb"]);
  const reported = readingOf(system["mem_max_kb"]);
  const maxKb = reported !== null && reported > 0 ? reported : null;
  return {
    level: memoryLevel(rssKb, maxKb, thresholds),
    percent: memoryPercent(rssKb, maxKb),
    rssKb,
    maxKb,
  };
}

/** The thresholds as whole percentages, for wording (`{ warning: 25, critical: 50 }`). */
export function memoryThresholdPercents(
  thresholds: NdmspcMemoryThresholds = memoryThresholdsFromEnv(),
): { warning: number; critical: number } {
  return {
    warning: Math.round(thresholds.warning * 100),
    critical: Math.round(thresholds.critical * 100),
  };
}
