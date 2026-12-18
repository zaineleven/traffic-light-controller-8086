/**
 * Traffic Rules & Intersection Geometry
 *
 * Pure helper functions and constants shared by the PixiJS entities.
 * All phase/lamp decisions come directly from `controller.ts` state.
 */

import {
  type ControllerState,
  Lamp,
  Mode,
  getLamps,
  isPedestrianWalkActive,
} from '../engine/controller';

export const SCENE_WIDTH = 900;
export const SCENE_HEIGHT = 640;
export const CX = 450;
export const CY = 320;

export const ROAD_HALF = 70; // 140px total road width (70px per lane)
export const NS_LEFT = CX - ROAD_HALF;   // 380
export const NS_RIGHT = CX + ROAD_HALF;  // 520
export const EW_TOP = CY - ROAD_HALF;    // 250
export const EW_BOTTOM = CY + ROAD_HALF; // 390

// Right-hand traffic lane centerlines
export const LANE_SB_X = CX - 35; // 415 (Southbound, moving +Y)
export const LANE_NB_X = CX + 35; // 485 (Northbound, moving -Y)
export const LANE_EB_Y = CY + 35; // 355 (Eastbound, moving +X)
export const LANE_WB_Y = CY - 35; // 285 (Westbound, moving -X)

// Stop line coordinates (front bumper stops here, outside crosswalks)
export const STOP_SB_Y = 196;
export const STOP_NB_Y = 444;
export const STOP_EB_X = 326;
export const STOP_WB_X = 574;

// Crosswalk bounding bands
export const CROSSWALK_N = { x1: NS_LEFT + 6, x2: NS_RIGHT - 6, y1: 205, y2: 238 };
export const CROSSWALK_S = { x1: NS_LEFT + 6, x2: NS_RIGHT - 6, y1: 402, y2: 435 };
export const CROSSWALK_W = { x1: 335, x2: 368, y1: EW_TOP + 6, y2: EW_BOTTOM - 6 };
export const CROSSWALK_E = { x1: 532, x2: 565, y1: EW_TOP + 6, y2: EW_BOTTOM - 6 };

export type Direction = 'N' | 'S' | 'E' | 'W';

/**
 * Returns true if cars approaching from `dir` are allowed to enter the junction.
 * Cars already past the stop line always continue regardless of this value.
 */
export function canApproachProceed(dir: Direction, state: ControllerState): boolean {
  if (state.mode === Mode.EMERGENCY) {
    return false;
  }
  if (state.mode === Mode.NIGHT) {
    // Flashing yellow: cars proceed slowly and carefully
    return true;
  }
  const lamps = getLamps(state);
  if (dir === 'N' || dir === 'S') {
    return lamps.ns === Lamp.GREEN;
  }
  return lamps.ew === Lamp.GREEN;
}

/**
 * Returns true only during phase 6 (Pedestrian Walk) when not in Emergency/Night.
 */
export function canPedestriansCross(state: ControllerState): boolean {
  return isPedestrianWalkActive(state);
}
