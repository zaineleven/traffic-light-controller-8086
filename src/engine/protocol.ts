/**
 * Serial Protocol Parser & Encoder
 *
 * Protocol: single ASCII characters at 9600 baud 8N1.
 *   '0'..'6' : Enter phase N
 *   'E'      : Emergency mode (all red)
 *   'F'      : Night mode (flashing yellow)
 *   'A'      : Automatic mode
 *   'M'      : Manual mode
 *   'P'      : Pedestrian request registered
 */

import {
  type ControllerState,
  Mode,
  type PhaseId,
  getPhaseDuration,
} from './controller';

export type ProtocolChar =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | 'E'
  | 'F'
  | 'A'
  | 'M'
  | 'P';

const VALID_CHARS = new Set<string>([
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  'E',
  'F',
  'A',
  'M',
  'P',
]);

export function isValidProtocolChar(ch: string): ch is ProtocolChar {
  return VALID_CHARS.has(ch.toUpperCase());
}

export function parseProtocolChar(raw: string): ProtocolChar | null {
  const upper = raw.toUpperCase();
  return isValidProtocolChar(upper) ? upper : null;
}

/**
 * Apply an incoming protocol character from the 8086 assembly (or simulator)
 * to the local mirror state. Keeps statistics (`cycleCount`, `pedCount`,
 * `emergCount`) synchronized with observed transitions.
 */
export function applyProtocolChar(
  state: ControllerState,
  rawChar: string
): { state: ControllerState; accepted: ProtocolChar | null } {
  const ch = parseProtocolChar(rawChar);
  if (!ch) {
    return { state, accepted: null };
  }

  if (ch >= '0' && ch <= '6') {
    const nextPhase = Number(ch) as PhaseId;
    const cycleCompleted = state.phase === 4 && nextPhase === 5 ? 1 : 0;
    const pedStarted = nextPhase === 6 && state.phase !== 6 ? 1 : 0;

    return {
      accepted: ch,
      state: {
        ...state,
        phase: nextPhase,
        timer: getPhaseDuration(nextPhase, state.greenTime),
        pedWait: nextPhase === 6 ? false : state.pedWait,
        cycleCount: state.cycleCount + cycleCompleted,
        pedCount: state.pedCount + pedStarted,
      },
    };
  }

  switch (ch) {
    case 'E':
      return {
        accepted: ch,
        state: {
          ...state,
          mode: Mode.EMERGENCY,
          emergCount: state.mode === Mode.EMERGENCY ? state.emergCount : state.emergCount + 1,
        },
      };

    case 'F':
      return {
        accepted: ch,
        state: {
          ...state,
          mode: Mode.NIGHT,
          blink: true,
          pedWait: false,
        },
      };

    case 'A':
      return {
        accepted: ch,
        state: {
          ...state,
          mode: Mode.AUTO,
          timer: getPhaseDuration(state.phase, state.greenTime),
        },
      };

    case 'M':
      return {
        accepted: ch,
        state: {
          ...state,
          mode: Mode.MANUAL,
        },
      };

    case 'P':
      return {
        accepted: ch,
        state: {
          ...state,
          pedWait: true,
        },
      };
  }
  return { state, accepted: null };
}

/**
 * Filter emitted protocol bytes that should be forwarded to the Arduino.
 * Arduino expects '0'..'6', 'E', 'F', 'A', 'M' (and ignores 'P' until phase '6').
 */
export function encodeForArduino(ch: string): string | null {
  const parsed = parseProtocolChar(ch);
  if (!parsed || parsed === 'P') return null;
  return parsed;
}
