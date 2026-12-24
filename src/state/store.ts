/**
 * Zustand Store — Central Reactive State Synchronized with C++ REST API
 *
 * Polls GET /api/status every 500ms (with overlap protection) and sends
 * real POST /api/* requests for all user controls.
 */

import { create } from 'zustand';
import {
  dtoToControllerState,
  fetchBackendStatus,
  sendCommandToBackend,
} from '../api/backendClient';
import {
  type ControllerState,
  type LocalCommand,
  createInitialState,
} from '../engine/controller';

export interface ApiLogEntry {
  id: number;
  time: string;
  dir: 'RX' | 'TX' | 'SYS';
  byte: string;
  note: string;
}

const MAX_LOG_ENTRIES = 120;
let nextLogId = 1;
let pollInFlight = false;

function formatTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export interface IntersectionStore {
  controller: ControllerState;
  backendConnected: boolean;
  backendLoading: boolean;
  backendError: string | null;
  inlineAssemblyActive: boolean;
  lastSyncTime: string | null;
  serialLog: ApiLogEntry[];
  carsPassed: number;
  pedestrianSpawnTrigger: number;

  // Actions
  syncFromBackend: () => Promise<void>;
  sendCommand: (cmd: LocalCommand) => Promise<void>;
  incrementCarsPassed: () => void;
  clearSerialLog: () => void;
}

export const useIntersectionStore = create<IntersectionStore>((set, get) => {
  const appendLog = (dir: 'RX' | 'TX' | 'SYS', byte: string, note: string) => {
    const entry: ApiLogEntry = {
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

  return {
    controller: createInitialState(),
    backendConnected: false,
    backendLoading: true,
    backendError: null,
    inlineAssemblyActive: false,
    lastSyncTime: null,
    serialLog: [
      {
        id: nextLogId++,
        time: formatTime(),
        dir: 'SYS',
        byte: 'API',
        note: 'Connecting to C++ REST API (http://localhost:8080)...',
      },
    ],
    carsPassed: 0,
    pedestrianSpawnTrigger: 0,

    clearSerialLog: () => set({ serialLog: [] }),

    incrementCarsPassed: () => set((s) => ({ carsPassed: s.carsPassed + 1 })),

    syncFromBackend: async () => {
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const dto = await fetchBackendStatus();
        const prev = get().controller;
        const wasConnected = get().backendConnected;
        const next = dtoToControllerState(dto);

        const pedTriggered = !prev.pedWait && next.pedWait;

        set((s) => ({
          controller: next,
          backendConnected: true,
          backendLoading: false,
          backendError: null,
          inlineAssemblyActive: dto.inlineAssemblyActive,
          lastSyncTime: formatTime(),
          pedestrianSpawnTrigger: pedTriggered
            ? s.pedestrianSpawnTrigger + 1
            : s.pedestrianSpawnTrigger,
        }));

        if (!wasConnected) {
          appendLog('SYS', '200', 'Connected to C++ backend (Inline Assembly active).');
        } else if (prev.phase !== next.phase || prev.mode !== next.mode) {
          appendLog('RX', String(next.phase), `${dto.mode} · Phase ${next.phase}: ${dto.phaseName}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backend unreachable';
        const wasConnected = get().backendConnected;
        set({
          backendConnected: false,
          backendLoading: false,
          backendError: msg,
        });
        if (wasConnected) {
          appendLog('SYS', 'ERR', `Lost C++ backend connection: ${msg}`);
        }
      } finally {
        pollInFlight = false;
      }
    },

    sendCommand: async (cmd: LocalCommand) => {
      appendLog('TX', cmd, `POST command '${cmd}' to C++ API...`);
      try {
        const dto = await sendCommandToBackend(cmd);
        const prev = get().controller;
        const next = dtoToControllerState(dto);
        const pedTriggered = cmd === 'P' && !prev.pedWait && next.pedWait;

        set((s) => ({
          controller: next,
          backendConnected: true,
          backendLoading: false,
          backendError: null,
          inlineAssemblyActive: dto.inlineAssemblyActive,
          lastSyncTime: formatTime(),
          pedestrianSpawnTrigger: pedTriggered
            ? s.pedestrianSpawnTrigger + 1
            : s.pedestrianSpawnTrigger,
        }));
        appendLog('RX', String(next.phase), `OK -> ${dto.mode} · Phase ${next.phase} (${dto.phaseName})`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'API request failed';
        set({ backendError: msg });
        appendLog('SYS', 'ERR', `Command '${cmd}' failed: ${msg}`);
      }
    },
  };
});
