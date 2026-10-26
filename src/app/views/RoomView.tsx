import { NdmspcAuthProvider, NdmspcLogin, NdmspcRoom } from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";

import { AUTH_SERVICE } from "../services";
import { ROOM_API_URL, ROOM_TOOLS_VIEW, numberFromEnv } from "./shared";

/**
 * The single-room view: one room, its websocket and its tools. It opens
 * disconnected — the URL is there to be checked or changed, and `Connect` is
 * what opens the socket.
 */
export default function RoomView() {
  const room = (
    <NdmspcRoom
      apiUrl={ROOM_API_URL}
      autoConnect={false}
      toolsView={ROOM_TOOLS_VIEW}
      logLines={numberFromEnv(env("VITE_NDMSPC_LOG_LINES"))}
      maxMessages={numberFromEnv(env("VITE_NDMSPC_LOG_MESSAGES"))}
      title="Room"
    />
  );
  // A build with no sign-in method has nothing to gate with: signing in is asked for only when there
  // is a method to ask with, and otherwise the view runs anonymously — which is the caller the router
  // accepts, and who `VITE_NDMSPC_ANONYMOUS_USER` names.
  if (AUTH_SERVICE === undefined) return room;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{room}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
