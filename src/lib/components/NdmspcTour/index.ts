/**
 * NDMSPC UI — the tutorial component barrel.
 *
 * `NdmspcTour` is the whole feature (guided tour + Help panel); mount it once
 * near the app root. The tour's own logic and types live in `src/lib/tour`.
 */
export { default as NdmspcTour } from "./NdmspcTour";
export type { NdmspcTourProps } from "./NdmspcTour";
export { default as NdmspcTourTrigger } from "./NdmspcTourTrigger";
export type { NdmspcTourTriggerProps } from "./NdmspcTourTrigger";
export { default as NdmspcHelpPanel } from "./NdmspcHelpPanel";
export type { NdmspcHelpPanelProps } from "./NdmspcHelpPanel";
