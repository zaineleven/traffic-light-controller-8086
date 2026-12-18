import { Mode, PHASES, getPhaseDuration } from '../engine/controller';
import { useIntersectionStore } from '../state/store';

export function PhaseTimeline() {
  const controller = useIntersectionStore((s) => s.controller);
  const isSpecial = controller.mode === Mode.EMERGENCY || controller.mode === Mode.NIGHT;

  return (
    <section
      aria-label="Phase Timeline"
      className="bg-[#161920] border border-[#262b36] rounded-md p-3"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-display text-xs font-bold uppercase tracking-widest text-[#9ca3af]">
          7-Phase Sequence
        </span>
        {controller.pedWait && !isSpecial && (
          <span className="font-mono text-[11px] font-semibold text-[#f5b800]">
            Walk Queued → Phase 6
          </span>
        )}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {PHASES.map((p) => {
          const isActive = !isSpecial && controller.phase === p.id;
          const total = getPhaseDuration(p.id, controller.greenTime);
          const progressPct =
            isActive && controller.mode === Mode.AUTO && total > 0
              ? Math.max(0, Math.min(100, ((total - controller.timer) / total) * 100))
              : isActive
                ? 100
                : 0;

          return (
            <div
              key={p.id}
              className={`relative overflow-hidden rounded border px-1.5 py-2 text-center transition-colors ${
                isActive
                  ? 'bg-[#1e222b] border-[#f5b800] text-[#f5b800]'
                  : 'bg-[#111317] border-[#262b36] text-[#9ca3af]'
              }`}
            >
              <div className="font-mono text-[10px] font-bold leading-none">P{p.id}</div>
              <div className="font-display text-[11px] font-semibold tracking-wide mt-1 truncate">
                {p.shortName}
              </div>
              {/* Progress bar inside active phase */}
              <div className="mt-1.5 h-1 w-full bg-[#262b36] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isActive ? 'bg-[#f5b800]' : 'bg-transparent'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
