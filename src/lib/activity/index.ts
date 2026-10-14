/**
 * NDMSPC UI — activity core barrel.
 *
 * The in-flight operations the app-wide overlay renders, driven by the room
 * session and usable by any other part of an app.
 */
export { beginActivity, endAllActivity, getActivityState, subscribeActivity } from "./activity";
export type {
  NdmspcActivity,
  NdmspcActivityHandle,
  NdmspcActivityOptions,
  NdmspcActivityState,
} from "./activity";
export { activityHosted, hostActivity, subscribeActivityHost } from "./host";
