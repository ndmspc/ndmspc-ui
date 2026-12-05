import { handleMessage, type HistogramMessageContext } from "@ndmspc/ndmvr";
import type { NdmspcRoomSession } from "./NdmspcRoomSession";
import type { NdmspcWsFrame } from "./types";

export function forwardRoomFrame(
  frame: NdmspcWsFrame,
  session: NdmspcRoomSession,
  context?: HistogramMessageContext,
) {
  void handleMessage(frame.raw, { viewport: null, ...context, source: session }).catch(() => {
    console.error("Could not process a room frame in the 3D scene.");
  });
}
