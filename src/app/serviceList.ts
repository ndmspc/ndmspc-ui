/**
 * NDMSPC UI (demo app) — the `VITE_NDMSPC_SERVICES` list.
 *
 * Pure, so the parsing rules can be exercised on their own; `services.ts` is
 * where the environment is actually read.
 */

/** A view this build can show. */
export type NdmspcServiceKey = "rooms" | "room" | "tools";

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
  for (const entry of (value ?? "").split(",")) {
    const [name, option] = entry.trim().toLowerCase().split(":");
    if (name !== "rooms" && name !== "room" && name !== "tools") continue;
    if (services.some((service) => service.key === name)) continue;
    const service: NdmspcService = { key: name, label: SERVICE_LABELS[name] };
    if (name === "tools" && option === "http") service.mode = "http";
    services.push(service);
  }
  if (services.length === 0) return FALLBACK.map((service) => ({ ...service }));
  return services;
}
