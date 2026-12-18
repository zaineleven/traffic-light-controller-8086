/**
 * Zustand Store — Central Reactive State for Live Intersection
 *
 * Bridges the pure 8086-faithful state machine (`controller.ts`),
 * Web Serial links (`assemblyLink.ts`, `arduinoLink.ts`), the simulator,
 * and the PixiJS / React views.
 */

import { create } from 'zustand';
import {
  type ControllerState,
  type LocalCommand,
  Mode,
  createInitialState,
  handleCommand,
  tickOneSecond,
} from '../engine/controller';
import { applyProtocolChar, encodeForArduino } from '../engine/protocol';
import { ArduinoLink } from '../serial/arduinoLink';
import { AssemblyLink, isWebSerialSupported } from '../serial/assemblyLink';
import { AssemblySimulator } from '../serial/simulator';

export type LinkSource = 'demo' | 'live' | 'simulated';

export interface SerialLogEntry {
  id: number;
  time: string;
  dir: 'RX' | 'TX' | 'SYS';
  byte: string;
  note: string;
}

const MAX_LOG_ENTRIES = 120;
let nextLogId = 1;

const assemblyLink = new AssemblyLink();
const arduinoLink = new ArduinoLink();
const simulator = new AssemblySimulator();

function formatTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function describeProtocolByte(ch: string): string {
  switch (ch) {
    case '0': return 'Phase 0: NS Green';
    case '1': return 'Phase 1: NS Yellow';
    case '2': return 'Phase 2: All Red';
    case '3': return 'Phase 3: EW Green';
    case '4': return 'Phase 4: EW Yellow';
    case '5': return 'Phase 5: All Red';
    case '6': return 'Phase 6: Ped Walk';
    case 'E': return 'Emergency Mode';
    case 'F': return 'Night Flash Mode';
    case 'A': return 'Automatic Mode';
    case 'M': return 'Manual Mode';
    case 'P': return 'Pedestrian Request';
    default: return `Byte '${ch}'`;
  }
}

export interface IntersectionStore {
  controller: ControllerState;
  linkSource: LinkSource;
  arduinoConnected: boolean;
  serialSupported: boolean;
  serialLog: SerialLogEntry[];
  carsPassed: number;
  pedestrianSpawnTrigger: number;

  // Actions
  sendCommand: (cmd: LocalCommand) => void;
  tickSecond: () => void;
  receiveAssemblyByte: (rawChar: string) => void;
  linkAssembly: () => Promise<void>;
  unlinkAssembly: () => Promise<void>;
  connectArduino: () => Promise<void>;
  disconnectArduino: () => Promise<void>;
  toggleSimulateAssembly: () => void;
  incrementCarsPassed: () => void;
  clearSerialLog: () => void;
  addSystemLog: (note: string) => void;
}

export const useIntersectionStore = create<IntersectionStore>((set, get) => {
  const appendLog = (dir: 'RX' | 'TX' | 'SYS', byte: string, note: string) => {
    const entry: SerialLogEntry = {
      id: nextLogId++,
      time: formatTime(),
      dir,
      byte,
      note,
    };
    set((s) => ({
      serialLog: [...s.serialLog.slice(-(MAX_LOG_ENTRIES - 1)), entry],
    }));
  };

  const forwardToArduino = (bytes: string[]) => {
    for (const raw of bytes) {
      const encoded = encodeForArduino(raw);
      if (!encoded) continue;
      if (arduinoLink.isConnected) {
        void arduinoLink.sendByte(encoded, (msg) => appendLog('SYS', '-', msg));
        appendLog('TX', encoded, `-> Arduino (${describeProtocolByte(encoded)})`);
      } else {
        appendLog('TX', encoded, `Demo TX (${describeProtocolByte(encoded)})`);
      }
    }
  };

  return {
    controller: createInitialState(),
    linkSource: 'demo',
    arduinoConnected: false,
    serialSupported: isWebSerialSupported(),
    serialLog: [
      {
        id: nextLogId++,
        time: formatTime(),
        dir: 'SYS',
        byte: '-',
        note: 'Controller initialized in Demo mode (Phase 0: NS Green).',
      },
    ],
    carsPassed: 0,
    pedestrianSpawnTrigger: 0,

    addSystemLog: (note: string) => appendLog('SYS', '-', note),

    clearSerialLog: () => set({ serialLog: [] }),

    incrementCarsPassed: () => set((s) => ({ carsPassed: s.carsPassed + 1 })),

    sendCommand: (cmd: LocalCommand) => {
      const { linkSource } = get();
      // If simulator was running, stop it so manual/local controls always respond immediately
      if (linkSource === 'simulated') {
        simulator.stop();
        set({ linkSource: 'demo' });
        appendLog('SYS', '-', 'Switched to manual/local control.');
      } else if (linkSource === 'live') {
        appendLog('SYS', cmd, 'Ignored local control: controlled by assembly.');
        return;
      }

      let current = get().controller;
      // Pressing Next Phase (N) from any mode automatically enters Manual mode first
      if (cmd === 'N' && current.mode !== Mode.MANUAL) {
        const toManual = handleCommand(current, 'M');
        current = toManual.state;
        set({ controller: current });
        if (toManual.emitted.length > 0) {
          forwardToArduino(toManual.emitted);
        }
      }

      const { state: next, emitted } = handleCommand(current, cmd);
      const pedTriggered = cmd === 'P' && !current.pedWait && next.pedWait;

      set((s) => ({
        controller: next,
        pedestrianSpawnTrigger: pedTriggered
          ? s.pedestrianSpawnTrigger + 1
          : s.pedestrianSpawnTrigger,
      }));

      if (emitted.length > 0) {
        forwardToArduino(emitted);
      }
    },

    tickSecond: () => {
      const { linkSource, controller } = get();
      if (linkSource === 'demo') {
        const { state: next, emitted } = tickOneSecond(controller);
        set({ controller: next });
        if (emitted.length > 0) {
          forwardToArduino(emitted);
        }
        return;
      }

      // In Live or Simulated mode, assembly owns phase transitions,
      // but we still animate the 1s countdown & night blink locally.
      if (controller.mode === Mode.NIGHT) {
        set({
          controller: { ...controller, blink: !controller.blink },
        });
      } else if (controller.mode === Mode.AUTO && controller.timer > 1) {
        set({
          controller: { ...controller, timer: controller.timer - 1 },
        });
      }
    },

    receiveAssemblyByte: (rawChar: string) => {
      const { controller } = get();
      const { state: next, accepted } = applyProtocolChar(controller, rawChar);
      if (!accepted) return;

      const pedTriggered = accepted === 'P' && !controller.pedWait && next.pedWait;
      set((s) => ({
        controller: next,
        pedestrianSpawnTrigger: pedTriggered
          ? s.pedestrianSpawnTrigger + 1
          : s.pedestrianSpawnTrigger,
      }));

      appendLog('RX', accepted, `<- Assembly (${describeProtocolByte(accepted)})`);

      const forArduino = encodeForArduino(accepted);
      if (forArduino) {
        if (arduinoLink.isConnected) {
          void arduinoLink.sendByte(forArduino, (msg) => appendLog('SYS', '-', msg));
          appendLog('TX', forArduino, `-> Arduino (${describeProtocolByte(forArduino)})`);
        }
      }
    },

    linkAssembly: async () => {
      const { linkSource } = get();
      if (linkSource === 'simulated') {
        simulator.stop();
      }
      const ok = await assemblyLink.connect({
        onByte: (ch) => get().receiveAssemblyByte(ch),
        onLog: (msg) => appendLog('SYS', '-', msg),
        onDisconnect: (reason) => {
          appendLog('SYS', '-', `Falling back to Demo mode (${reason ?? 'disconnected'}).`);
          set({ linkSource: 'demo' });
        },
      });
      if (ok) {
        set({ linkSource: 'live' });
      }
    },

    unlinkAssembly: async () => {
      await assemblyLink.disconnect();
      appendLog('SYS', '-', 'Assembly link closed. Returned to Demo mode.');
      set({ linkSource: 'demo' });
    },

    connectArduino: async () => {
      const ok = await arduinoLink.connect({
        onLog: (msg) => appendLog('SYS', '-', msg),
        onDisconnect: () => set({ arduinoConnected: false }),
      });
      if (ok) {
        set({ arduinoConnected: true });
        // Sync current phase immediately
        const { controller } = get();
        const syncBytes: string[] = [];
        if (controller.mode === Mode.EMERGENCY) syncBytes.push('E');
        else if (controller.mode === Mode.NIGHT) syncBytes.push('F');
        else {
          syncBytes.push(controller.mode === Mode.MANUAL ? 'M' : 'A');
          syncBytes.push(String(controller.phase));
        }
        forwardToArduino(syncBytes);
      }
    },

    disconnectArduino: async () => {
      await arduinoLink.disconnect();
      appendLog('SYS', '-', 'Arduino disconnected.');
      set({ arduinoConnected: false });
    },

    toggleSimulateAssembly: () => {
      const { linkSource } = get();
      if (linkSource === 'simulated') {
        simulator.stop();
        appendLog('SYS', '-', 'Assembly simulator stopped. Returned to Demo mode.');
        set({ linkSource: 'demo' });
        return;
      }

      if (linkSource === 'live') {
        void assemblyLink.disconnect();
      }

      set({
        linkSource: 'simulated',
        controller: createInitialState(),
      });
      appendLog('SYS', '-', 'Assembly simulator started (feeding scripted bytes).');
      simulator.start((ch) => get().receiveAssemblyByte(ch));
    },
  };
});
