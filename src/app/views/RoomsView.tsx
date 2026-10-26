import { NdmspcApp } from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";

import { AUTH_SERVICE } from "../services";
import { ROOM_TOOLS_VIEW, listFromEnv, numberFromEnv } from "./shared";

/** The room-management view: the room list, and the room it swaps to on entry. */
export default function RoomsView() {
  return (
    <NdmspcApp
      authService={AUTH_SERVICE}
      roomsBaseUrl={env("VITE_NDMSPC_ROOM_URL")}
      roomsRefreshSeconds={numberFromEnv(env("VITE_NDMSPC_ROOM_REFRESH_SECONDS"))}
      roomsVersionRows={numberFromEnv(env("VITE_NDMSPC_ROOM_VERSIONS"))}
      roomsAdmins={listFromEnv(env("VITE_NDMSPC_ROOM_ADMINS"))}
      roomsUser={env("VITE_NDMSPC_ANONYMOUS_USER")}
      roomToolsView={ROOM_TOOLS_VIEW}
      logLines={numberFromEnv(env("VITE_NDMSPC_LOG_LINES"))}
      logMessages={numberFromEnv(env("VITE_NDMSPC_LOG_MESSAGES"))}
      statsBaseUrl={env("VITE_NDMSPC_ROOM_URL") ?? ""}
      statsRefreshSeconds={numberFromEnv(env("VITE_NDMSPC_STATS_REFRESH_SECONDS"))}
      showUserInfo={false}
    />
  );
}
