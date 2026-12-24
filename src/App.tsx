import { useEffect, useRef } from 'react';
import type { LocalCommand } from './engine/controller';
import { IntersectionScene } from './scene/Intersection';
import { useIntersectionStore } from './state/store';
import { ConnectionPanel } from './ui/ConnectionPanel';
import { Controls } from './ui/Controls';
import { PhaseTimeline } from './ui/PhaseTimeline';
import { StatusPanel } from './ui/StatusPanel';

const KEY_TO_CMD: Record<string, LocalCommand> = {
  A: 'A',
  M: 'M',
  N: 'N',
  E: 'E',
  P: 'P',
  F: 'F',
  '+': '+',
  '=': '=',
  '-': '-',
  R: 'R',
};

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sendCommand = useIntersectionStore((s) => s.sendCommand);
  const syncFromBackend = useIntersectionStore((s) => s.syncFromBackend);
  const backendConnected = useIntersectionStore((s) => s.backendConnected);
  const inlineAssemblyActive = useIntersectionStore((s) => s.inlineAssemblyActive);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new IntersectionScene();
    void scene.mount(host);

    return () => {
      scene.destroy();
    };
  }, []);

  // Poll C++ REST API every 500ms for real-time state synchronization
  useEffect(() => {
    void syncFromBackend();
    const id = window.setInterval(() => {
      void syncFromBackend();
    }, 500);
    return () => window.clearInterval(id);
  }, [syncFromBackend]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      const cmd = KEY_TO_CMD[key];
      if (!cmd) return;

      e.preventDefault();
      void sendCommand(cmd);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sendCommand]);

  return (
    <div className="min-h-screen bg-[#0e1014] text-[#e6e8ec] flex flex-col">
      {/* Top Control-Room Header */}
      <header className="border-b border-[#262b36] bg-gradient-to-r from-[#12151b] via-[#151a24] to-[#12151b] px-4 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="w-2.5 h-2 rounded-full bg-[#ef4444]" />
              <span className="w-2.5 h-2 rounded-full bg-[#f5b800]" />
              <span className="w-2.5 h-2 rounded-full bg-[#22c55e]" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wider leading-none text-[#e6e8ec]">
                Live Intersection
              </h1>
              <p className="text-xs text-[#9ca3af] mt-0.5">
                8086 Assembly · C++ REST Backend (Inline Assembly) · Interactive Dashboard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <span
              className={`px-2.5 py-1 rounded border font-semibold ${
                inlineAssemblyActive
                  ? 'bg-[#38bdf8]/15 border-[#38bdf8]/50 text-[#38bdf8]'
                  : 'bg-[#1e222b] border-[#3b4252] text-[#9ca3af]'
              }`}
            >
              {inlineAssemblyActive ? 'INLINE ASM ACTIVE' : 'ASM STANDBY'}
            </span>
            <span
              className={`px-2.5 py-1 rounded border font-semibold ${
                backendConnected
                  ? 'bg-[#22c55e]/15 border-[#22c55e]/50 text-[#4ade80]'
                  : 'bg-[#ef4444]/15 border-[#ef4444]/50 text-[#f87171]'
              }`}
            >
              {backendConnected ? 'C++ API ONLINE' : 'C++ API OFFLINE'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content: Intersection Canvas (left) + Control Panel (right) */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 space-y-3">
          <div className="rounded-md overflow-hidden border border-[#262b36] bg-[#161920] shadow-[0_0_40px_rgba(0,0,0,0.55)]">
            <div ref={canvasHostRef} className="w-full" />
          </div>
          <PhaseTimeline />
        </div>

        <aside className="lg:col-span-4 space-y-3">
          <StatusPanel />
          <Controls />
          <ConnectionPanel />
        </aside>
      </main>
    </div>
  );
}
