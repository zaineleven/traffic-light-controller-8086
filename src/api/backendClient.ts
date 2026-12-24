/**
 * REST API Client for the C++ Traffic Light Backend (http://localhost:8080)
 *
 * All traffic light state, countdowns, mode changes, and statistics are
 * driven by the C++ backend and its inline assembly bridge.
 */

import { type ControllerState, type LocalCommand, Mode, type PhaseId } from '../engine/controller';

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL) ||
  'http://localhost:8080';

export interface BackendStatusDto {
  mode: string;
  phase: number;
  phaseName: string;
  timer: number;
  resumeTo: number;
  pedWait: boolean;
  blink: boolean;
  greenTime: number;
  cycleCount: number;
  pedCount: number;
  emergCount: number;
  nsLamp: string;
  ewLamp: string;
  pedWalkActive: boolean;
  safetyOk: boolean;
  inlineAssemblyActive: boolean;
}

export function dtoToControllerState(dto: BackendStatusDto): ControllerState {
  const modeMap: Record<string, Mode> = {
    AUTO: Mode.AUTO,
    MANUAL: Mode.MANUAL,
    EMERGENCY: Mode.EMERGENCY,
    NIGHT: Mode.NIGHT,
  };
  return {
    mode: modeMap[dto.mode] ?? Mode.AUTO,
    phase: Math.max(0, Math.min(6, dto.phase)) as PhaseId,
    timer: dto.timer,
    resumeTo: Math.max(0, Math.min(6, dto.resumeTo)) as PhaseId,
    pedWait: Boolean(dto.pedWait),
    blink: Boolean(dto.blink),
    greenTime: dto.greenTime,
    cycleCount: dto.cycleCount,
    pedCount: dto.pedCount,
    emergCount: dto.emergCount,
  };
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchBackendHealth(): Promise<{ status: string; inlineAssembly: boolean }> {
  return requestJson('/api/health');
}

export async function fetchBackendStatus(): Promise<BackendStatusDto> {
  return requestJson('/api/status');
}

export async function sendCommandToBackend(cmd: LocalCommand): Promise<BackendStatusDto> {
  switch (cmd) {
    case 'A':
      return requestJson('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'AUTO' }),
      });
    case 'M':
      return requestJson('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'MANUAL' }),
      });
    case 'N':
      return requestJson('/api/next', { method: 'POST', body: '{}' });
    case 'P':
      return requestJson('/api/pedestrian', { method: 'POST', body: '{}' });
    case 'E':
      return requestJson('/api/emergency', { method: 'POST', body: '{}' });
    case 'F':
      return requestJson('/api/night', { method: 'POST', body: '{}' });
    case '+':
    case '=':
      return requestJson('/api/green-time', {
        method: 'POST',
        body: JSON.stringify({ action: 'inc' }),
      });
    case '-':
      return requestJson('/api/green-time', {
        method: 'POST',
        body: JSON.stringify({ action: 'dec' }),
      });
    case 'R':
      return requestJson('/api/reset', { method: 'POST', body: '{}' });
  }
}
