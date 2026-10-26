import { NDMSPC_ROOM_DEFAULT_API_URL } from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";

import { toolsViewFromEnv } from "../serviceList";

/** Room `/api` URL, for the views that talk to a single room. */
export const ROOM_API_URL = env("VITE_NDMSPC_ROOM_API_URL") ?? NDMSPC_ROOM_DEFAULT_API_URL;

/** Which tool panel a room or the tools view shows. */
export const ROOM_TOOLS_VIEW = toolsViewFromEnv(env("VITE_NDMSPC_ROOM_TOOLS_VIEW"));

/** Parses an optional numeric env var; `undefined` keeps the library default. */
export function numberFromEnv(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parses an optional comma-separated env var; `undefined` keeps the library default. */
export function listFromEnv(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return entries.length === 0 ? undefined : entries;
}
