/**
 * NDMSPC UI — tutorial core barrel.
 *
 * The workflow steps, the per-tool tour, the tool reference its Help panel
 * shows, and the module store that drives them. Framework-agnostic: the React
 * component lives in `components/NdmspcTour` and reads this.
 */
export { tourCatalogue } from "./catalogue";
export { buildSteps, HELP_POINTER_GROUP, helpPointerStep, tourSteps } from "./steps";
export {
  forgetTour,
  helpPointerSeen,
  helpTipSeen,
  markHelpPointerSeen,
  markHelpTipSeen,
  markTourSeen,
  tourSeen,
} from "./seen";
export { actionOfTool, groupOfTool, pathOfAction, toolTourSteps, tourLabelOf } from "./tools";
export {
  backTour,
  clearTourContext,
  closeHelp,
  countDraw,
  EMPTY_TOUR_CONTEXT,
  getTourState,
  nextTour,
  openHelp,
  setTourContext,
  setTourFocus,
  setTourIndex,
  startToolTour,
  startTour,
  stopTour,
  subscribeTour,
} from "./store";
export type { NdmspcTourState } from "./store";
export type {
  NdmspcTourContext,
  NdmspcTourFocus,
  NdmspcTourPlacement,
  NdmspcTourStep,
} from "./types";
export type { NdmspcTourTool, NdmspcTourToolField, NdmspcTourToolGroup } from "./catalogue";
