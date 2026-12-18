/**
 * Traffic Light Controller State Machine
 *
 * Faithful TypeScript port of the 8086 assembly controller (MAIN / HANDLE_KEY /
 * NEXT_PHASE / ONE_SECOND / DRAW_LAMPS). Kept 100% pure with zero UI or DOM
 * dependencies so it can be unit-tested directly with Vitest.
 */

export const Mode = {
  AUTO: 'AUTO',
  MANUAL: 'MANUAL',
  EMERGENCY: 'EMERGENCY',
  NIGHT: 'NIGHT',
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const Lamp = {
  OFF: 'OFF',
  RED: 'RED',
  YELLOW: 'YELLOW',
  GREEN: 'GREEN',
} as const;
export type Lamp = (typeof Lamp)[keyof typeof Lamp];

export type PhaseId = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface PhaseMeta {
  id: PhaseId;
  name: string;
  shortName: string;
  ns: Lamp;
  ew: Lamp;
}

export const MIN_GREEN = 5;
export const MAX_GREEN = 10;
export const YELLOW_TIME = 5;
export const CLEAR_TIME = 2;
export const WALK_TIME = 8;

/**
 * Phase lookup tables matching `ns_table` and `ew_table` in the 8086 assembly.
 * 0: NS Green, 1: NS Yellow, 2: All Red, 3: EW Green, 4: EW Yellow, 5: All Red, 6: Ped Walk
 */
export const NS_TABLE: readonly Lamp[] = [
  Lamp.GREEN,
  Lamp.YELLOW,
  Lamp.RED,
  Lamp.RED,
  Lamp.RED,
  Lamp.RED,
  Lamp.RED,
];

export const EW_TABLE: readonly Lamp[] = [
  Lamp.RED,
  Lamp.RED,
  Lamp.RED,
  Lamp.GREEN,
  Lamp.YELLOW,
  Lamp.RED,
  Lamp.RED,
];

export const PHASES: readonly PhaseMeta[] = [
  { id: 0, name: 'NS Green', shortName: 'NS G', ns: Lamp.GREEN, ew: Lamp.RED },
  { id: 1, name: 'NS Yellow', shortName: 'NS Y', ns: Lamp.YELLOW, ew: Lamp.RED },
  { id: 2, name: 'All Red (Clear)', shortName: 'ALL R', ns: Lamp.RED, ew: Lamp.RED },
  { id: 3, name: 'EW Green', shortName: 'EW G', ns: Lamp.RED, ew: Lamp.GREEN },
  { id: 4, name: 'EW Yellow', shortName: 'EW Y', ns: Lamp.RED, ew: Lamp.YELLOW },
  { id: 5, name: 'All Red (Clear)', shortName: 'ALL R', ns: Lamp.RED, ew: Lamp.RED },
  { id: 6, name: 'Pedestrian Walk', shortName: 'WALK', ns: Lamp.RED, ew: Lamp.RED },
];

export interface ControllerState {
  mode: Mode;
  phase: PhaseId;
  timer: number;
  resumeTo: PhaseId;
  pedWait: boolean;
  blink: boolean;
  greenTime: number;
  cycleCount: number;
  pedCount: number;
  emergCount: number;
}

export interface ControllerTransition {
  state: ControllerState;
  /** Protocol characters emitted by this transition (e.g. ['5', 'A'] or ['3']) */
  emitted: string[];
}

export type LocalCommand = 'A' | 'M' | 'N' | 'E' | 'P' | 'F' | '+' | '=' | '-' | 'R';

export function createInitialState(): ControllerState {
  return {
    mode: Mode.AUTO,
    phase: 0,
    timer: 10,
    resumeTo: 3,
    pedWait: false,
    blink: false,
    greenTime: 10,
    cycleCount: 0,
    pedCount: 0,
    emergCount: 0,
  };
}

/**
 * Mirrors `LOAD_TIMER` in assembly: returns the duration (in seconds)
 * for a given phase using the current `greenTime`.
 */
export function getPhaseDuration(phase: PhaseId, greenTime: number): number {
  switch (phase) {
    case 0:
    case 3:
      return greenTime;
    case 1:
    case 4:
      return YELLOW_TIME;
    case 6:
      return WALK_TIME;
    case 2:
    case 5:
    default:
      return CLEAR_TIME;
  }
}

/**
 * Mirrors `DRAW_LAMPS` in assembly: computes the active NS and EW lamps
 * for the current mode, phase, and night-blink state.
 */
export function getLamps(state: ControllerState): { ns: Lamp; ew: Lamp } {
  if (state.mode === Mode.EMERGENCY) {
    return { ns: Lamp.RED, ew: Lamp.RED };
  }
  if (state.mode === Mode.NIGHT) {
    const lamp = state.blink ? Lamp.YELLOW : Lamp.OFF;
    return { ns: lamp, ew: lamp };
  }
  return {
    ns: NS_TABLE[state.phase],
    ew: EW_TABLE[state.phase],
  };
}

/**
 * Safety invariant: in AUTO or MANUAL mode, North-South and East-West
 * must NEVER be GREEN or YELLOW at the same time.
 */
export function isSafeState(state: ControllerState): boolean {
  if (state.mode !== Mode.AUTO && state.mode !== Mode.MANUAL) {
    return true;
  }
  const { ns, ew } = getLamps(state);
  const nsActive = ns === Lamp.GREEN || ns === Lamp.YELLOW;
  const ewActive = ew === Lamp.GREEN || ew === Lamp.YELLOW;
  return !(nsActive && ewActive);
}

/**
 * Mirrors `NEXT_PHASE` in assembly:
 * - 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 0
 * - 4 -> 5 increments `cycleCount`
 * - At end of all-red (2 or 5): if `pedWait` is true, save next phase in `resumeTo`,
 *   clear `pedWait`, increment `pedCount`, and enter phase 6 (Walk).
 * - After phase 6, resume at `resumeTo`.
 */
export function nextPhase(state: ControllerState): ControllerTransition {
  let next: PhaseId;
  let resumeTo = state.resumeTo;
  let pedWait = state.pedWait;
  let cycleCount = state.cycleCount;
  let pedCount = state.pedCount;

  if (state.phase === 6) {
    next = resumeTo;
  } else if (state.phase === 2 || state.phase === 5) {
    // 2 -> 3, 5 -> 0
    const candidate: PhaseId = state.phase === 5 ? 0 : 3;
    if (pedWait) {
      resumeTo = candidate;
      pedWait = false;
      pedCount += 1;
      next = 6;
    } else {
      next = candidate;
    }
  } else {
    next = (state.phase + 1) as PhaseId;
    if (next === 5) {
      // EW yellow ended -> one full cycle completed
      cycleCount += 1;
    }
  }

  const nextState: ControllerState = {
    ...state,
    phase: next,
    timer: getPhaseDuration(next, state.greenTime),
    resumeTo,
    pedWait,
    cycleCount,
    pedCount,
  };

  return {
    state: nextState,
    emitted: [String(next)],
  };
}

/**
 * Mirrors `LEAVE_SPECIAL` in assembly:
 * When leaving EMERGENCY or NIGHT mode, restart safely from all-red phase 5 (2 s).
 */
function leaveSpecial(state: ControllerState): ControllerTransition {
  if (state.mode === Mode.EMERGENCY || state.mode === Mode.NIGHT) {
    return {
      state: {
        ...state,
        phase: 5,
        timer: CLEAR_TIME,
      },
      emitted: ['5'],
    };
  }
  return { state, emitted: [] };
}

/**
 * Mirrors `HANDLE_KEY` in assembly for local user input (keyboard or UI buttons).
 */
export function handleCommand(
  state: ControllerState,
  cmd: LocalCommand
): ControllerTransition {
  switch (cmd) {
    case 'A': {
      if (state.mode === Mode.AUTO) {
        return { state, emitted: [] };
      }
      const left = leaveSpecial(state);
      const nextState: ControllerState = {
        ...left.state,
        mode: Mode.AUTO,
        timer: getPhaseDuration(left.state.phase, left.state.greenTime),
      };
      return {
        state: nextState,
        emitted: [...left.emitted, 'A'],
      };
    }

    case 'M': {
      if (state.mode === Mode.MANUAL) {
        return { state, emitted: [] };
      }
      const left = leaveSpecial(state);
      return {
        state: {
          ...left.state,
          mode: Mode.MANUAL,
        },
        emitted: [...left.emitted, 'M'],
      };
    }

    case 'N': {
      if (state.mode !== Mode.MANUAL) {
        return { state, emitted: [] };
      }
      return nextPhase(state);
    }

    case 'E': {
      if (state.mode === Mode.EMERGENCY) {
        return { state, emitted: [] };
      }
      return {
        state: {
          ...state,
          mode: Mode.EMERGENCY,
          emergCount: state.emergCount + 1,
        },
        emitted: ['E'],
      };
    }

    case 'P': {
      if (state.phase === 6) {
        return { state, emitted: [] };
      }
      if (state.mode !== Mode.AUTO && state.mode !== Mode.MANUAL) {
        return { state, emitted: [] };
      }
      if (state.pedWait) {
        return { state, emitted: [] };
      }
      return {
        state: {
          ...state,
          pedWait: true,
        },
        emitted: ['P'],
      };
    }

    case 'F': {
      if (state.mode === Mode.NIGHT) {
        return { state, emitted: [] };
      }
      return {
        state: {
          ...state,
          mode: Mode.NIGHT,
          blink: true,
          pedWait: false,
        },
        emitted: ['F'],
      };
    }

    case '+':
    case '=': {
      if (state.greenTime >= MAX_GREEN) {
        return { state, emitted: [] };
      }
      return {
        state: {
          ...state,
          greenTime: state.greenTime + 1,
        },
        emitted: [],
      };
    }

    case '-': {
      if (state.greenTime <= MIN_GREEN) {
        return { state, emitted: [] };
      }
      return {
        state: {
          ...state,
          greenTime: state.greenTime - 1,
        },
        emitted: [],
      };
    }

    case 'R': {
      return {
        state: {
          ...state,
          cycleCount: 0,
          pedCount: 0,
          emergCount: 0,
        },
        emitted: [],
      };
    }
  }
}

/**
 * Mirrors `ONE_SECOND` in assembly: called once per elapsed 1-second tick.
 */
export function tickOneSecond(state: ControllerState): ControllerTransition {
  if (state.mode === Mode.NIGHT) {
    return {
      state: {
        ...state,
        blink: !state.blink,
      },
      emitted: [],
    };
  }

  if (state.mode === Mode.AUTO) {
    const nextTimer = state.timer - 1;
    if (nextTimer <= 0) {
      return nextPhase(state);
    }
    return {
      state: {
        ...state,
        timer: nextTimer,
      },
      emitted: [],
    };
  }

  return { state, emitted: [] };
}

/**
 * Helper to check if pedestrians are allowed to walk right now.
 * Matches assembly `DRAW_STATUS`: phase === 6 and not in EMERGENCY or NIGHT.
 */
export function isPedestrianWalkActive(state: ControllerState): boolean {
  return (
    state.phase === 6 &&
    state.mode !== Mode.EMERGENCY &&
    state.mode !== Mode.NIGHT
  );
}
