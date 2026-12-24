import { useEffect, useRef } from 'react';
import { useIntersectionStore } from '../state/store';

export function ConnectionPanel() {
  const backendConnected = useIntersectionStore((s) => s.backendConnected);
  const backendLoading = useIntersectionStore((s) => s.backendLoading);
  const backendError = useIntersectionStore((s) => s.backendError);
  const inlineAssemblyActive = useIntersectionStore((s) => s.inlineAssemblyActive);
  const lastSyncTime = useIntersectionStore((s) => s.lastSyncTime);
  const serialLog = useIntersectionStore((s) => s.serialLog);
  const syncFromBackend = useIntersectionStore((s) => s.syncFromBackend);
  const clearSerialLog = useIntersectionStore((s) => s.clearSerialLog);

  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [serialLog]);

  return (
    <section
      aria-label="C++ REST API & Assembly Monitor"
      className="bg-[#161920] border border-[#2a303d] rounded-md p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#262b36] pb-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-widest text-[#38bdf8]">
          C++ REST API Monitor
        </h2>
        <span
          className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
            backendLoading
              ? 'bg-[#f5b800]/15 text-[#f5b800] border-[#f5b800]/40'
              : backendConnected
                ? 'bg-[#22c55e]/15 text-[#4ade80] border-[#22c55e]/40'
                : 'bg-[#ef4444]/15 text-[#f87171] border-[#ef4444]/40'
          }`}
        >
          {backendLoading ? 'Connecting...' : backendConnected ? 'API Connected' : 'API Offline'}
        </span>
      </div>

      {/* Backend & Inline Assembly Telemetry */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Inline Assembly</div>
          <div className={`font-mono text-xs font-bold ${inlineAssemblyActive ? 'text-[#22c55e]' : 'text-[#9ca3af]'}`}>
            {inlineAssemblyActive ? 'ACTIVE (x86-64)' : 'STANDBY'}
          </div>
        </div>
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Last Sync</div>
          <div className="font-mono text-xs font-bold text-[#e6e8ec]">
            {lastSyncTime ?? '--:--:--'}
          </div>
        </div>
      </div>

      {backendError && (
        <div className="flex items-center justify-between gap-2 text-xs bg-[#ef4444]/10 border border-[#ef4444]/40 text-[#fca5a5] rounded px-2.5 py-2">
          <span className="truncate">Error: {backendError}</span>
          <button
            type="button"
            onClick={() => void syncFromBackend()}
            className="shrink-0 font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#ef4444]/20 border border-[#ef4444]/50 hover:bg-[#ef4444]/30 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Scrolling API Event Monitor */}
      <div className="bg-[#0b0d10] border border-[#262b36] rounded overflow-hidden">
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#111317] border-b border-[#262b36]">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#9ca3af]">
            API Traffic (500ms Poll)
          </span>
          <button
            type="button"
            onClick={clearSerialLog}
            className="font-mono text-[10px] text-[#9ca3af] hover:text-[#e6e8ec] cursor-pointer focus:outline-none focus-visible:underline"
          >
            Clear
          </button>
        </div>

        <div className="serial-scroll h-28 overflow-y-auto p-2 font-mono text-[11px] space-y-1">
          {serialLog.length === 0 ? (
            <div className="text-[#6b7280] italic">No API events yet.</div>
          ) : (
            serialLog.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2 leading-tight">
                <span className="text-[#6b7280] shrink-0">{entry.time}</span>
                <span
                  className={`shrink-0 font-bold ${
                    entry.dir === 'RX'
                      ? 'text-[#38bdf8]'
                      : entry.dir === 'TX'
                        ? 'text-[#22c55e]'
                        : 'text-[#f5b800]'
                  }`}
                >
                  {entry.dir}
                </span>
                <span className="text-[#e6e8ec] font-bold shrink-0">[{entry.byte}]</span>
                <span className="text-[#9ca3af] truncate">{entry.note}</span>
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </div>
    </section>
  );
}
