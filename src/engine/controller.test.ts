import { describe, expect, it } from 'vitest';
import {
  CLEAR_TIME,
  Lamp,
  MAX_GREEN,
  MIN_GREEN,
  Mode,
  type PhaseId,
  WALK_TIME,
  YELLOW_TIME,
  createInitialState,
  getLamps,
  handleCommand,
  isSafeState,
  nextPhase,
  tickOneSecond,
} from './controller';
import { applyProtocolChar } from './protocol';

describe('Traffic Light Controller State Machine', () => {
  it('cycles 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 0 with exact durations and increments cycleCount on 4 -> 5', () => {
    let state = createInitialState();
    expect(state.phase).toBe(0);
    expect(state.timer).toBe(10);
    expect(state.cycleCount).toBe(0);

    const expectedSequence: Array<{ phase: PhaseId; duration: number; cycles: number }> = [
      { phase: 1, duration: YELLOW_TIME, cycles: 0 },
      { phase: 2, duration: CLEAR_TIME, cycles: 0 },
      { phase: 3, duration: 10, cycles: 0 },
      { phase: 4, duration: YELLOW_TIME, cycles: 0 },
      { phase: 5, duration: CLEAR_TIME, cycles: 1 },
      { phase: 0, duration: 10, cycles: 1 },
    ];

    for (const step of expectedSequence) {
      // Tick down the current phase
      const ticks = state.timer;
      for (let i = 0; i < ticks; i++) {
        const res = tickOneSecond(state);
        state = res.state;
        expect(isSafeState(state)).toBe(true);
      }
      expect(state.phase).toBe(step.phase);
      expect(state.timer).toBe(step.duration);
      expect(state.cycleCount).toBe(step.cycles);
    }
  });

  it('enforces the safety invariant: NS and EW are never GREEN or YELLOW together in AUTO or MANUAL', () => {
    const phases: PhaseId[] = [0, 1, 2, 3, 4, 5, 6];
    for (const mode of [Mode.AUTO, Mode.MANUAL]) {
      for (const phase of phases) {
        const state = { ...createInitialState(), mode, phase };
        expect(isSafeState(state)).toBe(true);
        const lamps = getLamps(state);
        const nsGo = lamps.ns === Lamp.GREEN || lamps.ns === Lamp.YELLOW;
        const ewGo = lamps.ew === Lamp.GREEN || lamps.ew === Lamp.YELLOW;
        expect(nsGo && ewGo).toBe(false);
      }
    }
  });

  it('inserts pedestrian walk phase 6 after all-red phase 2 and resumes at phase 3', () => {
    let state = createInitialState(); // phase 0
    const pedRes = handleCommand(state, 'P');
    state = pedRes.state;
    expect(state.pedWait).toBe(true);
    expect(pedRes.emitted).toEqual(['P']);

    // Advance 0 -> 1 -> 2
    state = nextPhase(state).state; // 1
    state = nextPhase(state).state; // 2
    expect(state.phase).toBe(2);

    // End of phase 2 -> should enter phase 6 (Walk) instead of 3
    const toWalk = nextPhase(state);
    state = toWalk.state;
    expect(state.phase).toBe(6);
    expect(state.timer).toBe(WALK_TIME);
    expect(state.pedWait).toBe(false);
    expect(state.pedCount).toBe(1);
    expect(state.resumeTo).toBe(3);
    expect(toWalk.emitted).toEqual(['6']);
    expect(getLamps(state)).toEqual({ ns: Lamp.RED, ew: Lamp.RED });

    // End of phase 6 -> resumes at phase 3
    const afterWalk = nextPhase(state);
    state = afterWalk.state;
    expect(state.phase).toBe(3);
    expect(afterWalk.emitted).toEqual(['3']);
  });

  it('inserts pedestrian walk phase 6 after all-red phase 5 and resumes at phase 0', () => {
    let state = { ...createInitialState(), phase: 4 as PhaseId, timer: YELLOW_TIME };
    state = handleCommand(state, 'P').state;
    state = nextPhase(state).state; // 5 (cycleCount = 1)
    expect(state.phase).toBe(5);
    expect(state.cycleCount).toBe(1);

    state = nextPhase(state).state; // 6
    expect(state.phase).toBe(6);
    expect(state.resumeTo).toBe(0);
    expect(state.pedCount).toBe(1);

    state = nextPhase(state).state; // 0
    expect(state.phase).toBe(0);
  });

  it('handles Emergency mode (all red, emergCount++) and restarts from phase 5 on A or M', () => {
    let state = createInitialState();
    const emerg = handleCommand(state, 'E');
    state = emerg.state;
    expect(state.mode).toBe(Mode.EMERGENCY);
    expect(state.emergCount).toBe(1);
    expect(emerg.emitted).toEqual(['E']);
    expect(getLamps(state)).toEqual({ ns: Lamp.RED, ew: Lamp.RED });

    // Leaving emergency with A restarts from phase 5 (all red, 2s)
    const resume = handleCommand(state, 'A');
    state = resume.state;
    expect(state.mode).toBe(Mode.AUTO);
    expect(state.phase).toBe(5);
    expect(state.timer).toBe(CLEAR_TIME);
    expect(resume.emitted).toEqual(['5', 'A']);
  });

  it('handles Night mode (flashing yellow at 1 Hz) and restarts from phase 5 on exit', () => {
    let state = createInitialState();
    state = handleCommand(state, 'P').state; // pedWait set
    const night = handleCommand(state, 'F');
    state = night.state;
    expect(state.mode).toBe(Mode.NIGHT);
    expect(state.blink).toBe(true);
    expect(state.pedWait).toBe(false); // cleared on night entry per assembly
    expect(night.emitted).toEqual(['F']);
    expect(getLamps(state)).toEqual({ ns: Lamp.YELLOW, ew: Lamp.YELLOW });

    // 1 second tick toggles blink off
    state = tickOneSecond(state).state;
    expect(state.blink).toBe(false);
    expect(getLamps(state)).toEqual({ ns: Lamp.OFF, ew: Lamp.OFF });

    // Leaving night with M restarts from phase 5
    const manual = handleCommand(state, 'M');
    state = manual.state;
    expect(state.mode).toBe(Mode.MANUAL);
    expect(state.phase).toBe(5);
    expect(manual.emitted).toEqual(['5', 'M']);
  });

  it('clamps greenTime between 5 and 10 seconds with + and -', () => {
    let state = createInitialState(); // 10
    state = handleCommand(state, '+').state;
    expect(state.greenTime).toBe(MAX_GREEN);

    for (let i = 0; i < 10; i++) {
      state = handleCommand(state, '-').state;
    }
    expect(state.greenTime).toBe(MIN_GREEN);

    state = handleCommand(state, '=').state; // '=' acts as '+'
    expect(state.greenTime).toBe(6);
  });

  it('holds phase in Manual mode until N is pressed, and resets stats on R', () => {
    let state = createInitialState();
    state = handleCommand(state, 'M').state;
    expect(state.mode).toBe(Mode.MANUAL);

    // Ticking 1 second in manual does not advance phase
    state = tickOneSecond(state).state;
    expect(state.phase).toBe(0);

    // N advances phase
    const next = handleCommand(state, 'N');
    state = next.state;
    expect(state.phase).toBe(1);
    expect(next.emitted).toEqual(['1']);

    // R resets stats
    state = { ...state, cycleCount: 4, pedCount: 2, emergCount: 1 };
    state = handleCommand(state, 'R').state;
    expect(state.cycleCount).toBe(0);
    expect(state.pedCount).toBe(0);
    expect(state.emergCount).toBe(0);
  });

  it('parses incoming protocol bytes identically to local state transitions', () => {
    let state = createInitialState();
    state = applyProtocolChar(state, 'p').state;
    expect(state.pedWait).toBe(true);
    state = applyProtocolChar(state, '6').state;
    expect(state.phase).toBe(6);
    expect(state.pedWait).toBe(false);
    expect(state.pedCount).toBe(1);
    state = applyProtocolChar(state, 'e').state;
    expect(state.mode).toBe(Mode.EMERGENCY);
    expect(state.emergCount).toBe(1);
    state = applyProtocolChar(state, '5').state;
    state = applyProtocolChar(state, 'A').state;
    expect(state.mode).toBe(Mode.AUTO);
    expect(state.phase).toBe(5);
  });
});
