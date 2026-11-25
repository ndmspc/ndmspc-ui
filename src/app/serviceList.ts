/**
 * NDMSPC UI (demo app) — the `VITE_NDMSPC_SERVICES` list.
 *
 * Pure, so the parsing rules can be exercised on their own; `services.ts` is
 * where the environment is actually read.
 */
import type { NdmspcRoomView } from "@/lib";

/** A view this build can show. */
export type NdmspcServiceKey = "rooms" | "room" | "tools" | "pad" | "schema" | "browser" | "stats";

/** One offered view, as a tab. */
export interface NdmspcService {
  key: NdmspcServiceKey;
  /** The tab's label. */
  label: string;
  /** Transport of the tools panel; only `tools` uses it. Defaults to `"ws"`. */
  mode?: "ws" | "http";
}

/** Label per service; the values accepted in the list. */
export const SERVICE_LABELS: Record<NdmspcServiceKey, string> = {
  rooms: "Current",
  room: "Room",
  tools: "Tools",
  pad: "Pad",
  schema: "Schema",
  browser: "Browser",
  stats: "Statistics",
};

/** What a build that lists nothing offers: the room itself, and its tools. */
const FALLBACK: readonly NdmspcService[] = [
  { key: "room", label: SERVICE_LABELS.room },
  { key: "tools", label: SERVICE_LABELS.tools },
];

/**
 * Parses the service list: comma-separated keys, in tab order, with an optional
 * `:http` transport on `tools`. Unknown and repeated entries are dropped; an
 * empty result falls back to `room,tools`.
 */
export function servicesFromEnv(value: string | undefined): NdmspcService[] {
  const services: NdmspcService[] = [];
  const known: readonly NdmspcServiceKey[] = [
    "rooms",
    "room",
    "tools",
    "pad",
    "schema",
    "browser",
    "stats",
  ];
  for (const entry of (value ?? "").split(",")) {
    const [name, option] = entry.trim().toLowerCase().split(":");
    if (!known.includes(name as NdmspcServiceKey)) continue;
    const key = name as NdmspcServiceKey;
    if (services.some((service) => service.key === key)) continue;
    const service: NdmspcService = { key, label: SERVICE_LABELS[key] };
    if (key === "tools" && option === "http") service.mode = "http";
    services.push(service);
  }
  if (services.length === 0) return FALLBACK.map((service) => ({ ...service }));
  return services;
}

/** Parses the room's view choice; `undefined` keeps the library default ("explorer"). */
export function toolsViewFromEnv(value: string | undefined): NdmspcRoomView | undefined {
  const normalized = value?.trim().toLowerCase();
  return normalized === "mcp" || normalized === "group" || normalized === "explorer"
    ? normalized
    : undefined;
}

/**
 * Parses an optional boolean env var: unset or empty keeps `fallback`, and
 * `false` / `0` / `no` (case-insensitively) turn it off; anything else is on.
 */
export function boolFromEnv(value: string | undefined, fallback = true): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  return normalized !== "false" && normalized !== "0" && normalized !== "no";
}
