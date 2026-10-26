/**
 * NDMSPC UI (demo app) — the wait shown while the 3D viewer loads.
 *
 * `App` is the only place that fetches and mounts the 3D env (a lazy `@ndmspc/ndmvr` chunk), so it is
 * the only place that knows when the wait is over. Kept out of the component so "one operation however
 * often it is begun, ending twice is harmless" is unit-tested.
 */
import { beginActivity } from "@/lib/activity";
import type { NdmspcActivityHandle } from "@/lib/activity";

/** Asks the pad that started the switch to go back to Pads (listened for by `NdmspcPadView`). */
export const SCENE_CANCEL_EVENT = "ndmspc:scene-cancel";

let wait: NdmspcActivityHandle | null = null;

/** Registers the wait, once. */
export function beginSceneWait(): void {
  if (wait !== null) return;
  wait = beginActivity({
    label: "Scene · loading",
    describe: "The 3D viewer loads the first time it is opened — it can take a moment.",
    // No delay: the mount is the load, and the overlay's usual 300 ms would swallow most of it (the
    // wait ends as soon as the surface is revealed). The dialog is the feedback for the whole wait.
    delayMs: 0,
    // Close, not Cancel: the download cannot be stopped, but the viewer can get on with the app
    // without 3D. The chunk keeps arriving and the env is kept mounted for the next open.
    close: () => {
      endSceneWait();
      window.dispatchEvent(new CustomEvent(SCENE_CANCEL_EVENT));
    },
  });
}

/** Ends it; safe whether or not it is still running. */
export function endSceneWait(): void {
  wait?.end();
  wait = null;
}
