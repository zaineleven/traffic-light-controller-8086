import { useEffect, useRef } from 'react';
import { useIntersectionStore } from '../state/store';

export function ConnectionPanel() {
  const linkSource = useIntersectionStore((s) => s.linkSource);
  const serialLog = useIntersectionStore((s) => s.serialLog);
  const toggleSimulateAssembly = useIntersectionStore((s) => s.toggleSimulateAssembly);
  const clearSerialLog = useIntersectionStore((s) => s.clearSerialLog);

  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [serialLog]);

  return (
    <section
      aria-label="Protocol Activity Log"
      className="bg-[#161920] border border-[#2a303d] rounded-md p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#262b36] pb-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-widest text-[#38bdf8]">
          Controller Stream & Log
        </h2>
        <span
          className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
            linkSource === 'simulated'
              ? 'bg-[#f5b800]/15 text-[#f5b800] border-[#f5b800]/40'
              : 'bg-[#22c55e]/15 text-[#4ade80] border-[#22c55e]/40'
          }`}
        >
          {linkSource === 'simulated' ? 'Auto Demo Script' : 'Interactive'}
        </span>
      </div>

      {/* Simulate scripted tour toggle */}
      <button
        type="button"
        onClick={toggleSimulateAssembly}
        aria-pressed={linkSource === 'simulated'}
        className={`w-full px-3 py-2 rounded text-xs font-semibold tracking-wide border flex items-center justify-between transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b800] ${
          linkSource === 'simulated'
            ? 'bg-[#f5b800]/15 border-[#f5b800] text-[#f5b800]'
            : 'bg-[#111317] border-[#262b36] text-[#e6e8ec] hover:border-[#38bdf8]/70'
        }`}
      >
        <span>Auto-Play Guided Tour</span>
        <span className="font-mono text-[11px]">
          {linkSource === 'simulated' ? 'RUNNING' : 'OFF'}
        </span>
      </button>

      {/* Scrolling Event Monitor */}
      <div className="bg-[#0b0d10] border border-[#262b36] rounded overflow-hidden">
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#111317] border-b border-[#262b36]">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#9ca3af]">
            State Transitions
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
            <div className="text-[#6b7280] italic">No events yet.</div>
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
