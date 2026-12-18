import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import {
  Lamp,
  Mode,
  PHASES,
  getLamps,
  getPhaseDuration,
  isPedestrianWalkActive,
} from '../engine/controller';
import { useIntersectionStore } from '../state/store';

const RING_RADIUS = 28;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatModeLabel(mode: Mode): { text: string; colorClass: string } {
  switch (mode) {
    case Mode.AUTO:
      return { text: 'AUTOMATIC', colorClass: 'text-[#22c55e]' };
    case Mode.MANUAL:
      return { text: 'MANUAL', colorClass: 'text-[#38bdf8]' };
    case Mode.EMERGENCY:
      return { text: 'EMERGENCY', colorClass: 'text-[#ef4444]' };
    case Mode.NIGHT:
      return { text: 'NIGHT FLASHING', colorClass: 'text-[#f5b800]' };
  }
}

function LampDot({ lamp, label }: { lamp: Lamp; label: string }) {
  const bg =
    lamp === Lamp.RED
      ? 'bg-[#ef4444] shadow-[0_0_10px_#ef4444]'
      : lamp === Lamp.YELLOW
        ? 'bg-[#f59e0b] shadow-[0_0_10px_#f59e0b]'
        : lamp === Lamp.GREEN
          ? 'bg-[#22c55e] shadow-[0_0_10px_#22c55e]'
          : 'bg-[#2c313d]';

  const text =
    lamp === Lamp.RED
      ? 'RED'
      : lamp === Lamp.YELLOW
        ? 'YELLOW'
        : lamp === Lamp.GREEN
          ? 'GREEN'
          : 'OFF';

  return (
    <div className="flex items-center gap-2 bg-[#111317] border border-[#262b36] px-2.5 py-1.5 rounded">
      <span className={`w-3 h-3 rounded-full ${bg} transition-all duration-150`} />
      <span className="text-[11px] uppercase tracking-wider text-[#9ca3af] font-semibold">
        {label}
      </span>
      <span className="font-mono text-xs font-semibold text-[#e6e8ec] ml-auto">
        {text}
      </span>
    </div>
  );
}

export function StatusPanel() {
  const controller = useIntersectionStore((s) => s.controller);
  const carsPassed = useIntersectionStore((s) => s.carsPassed);

  const ringRef = useRef<SVGCircleElement | null>(null);

  const lamps = getLamps(controller);
  const walkActive = isPedestrianWalkActive(controller);
  const phaseMeta = PHASES[controller.phase];
  const modeInfo = formatModeLabel(controller.mode);
  const totalDuration = getPhaseDuration(controller.phase, controller.greenTime);
  const showTimer = controller.mode === Mode.AUTO;
  const fraction = showTimer && totalDuration > 0 ? controller.timer / totalDuration : 0;

  useEffect(() => {
    if (!ringRef.current) return;
    const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, fraction)));
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    gsap.to(ringRef.current, {
      strokeDashoffset: offset,
      duration: reduced ? 0 : 0.35,
      ease: 'power2.out',
    });
  }, [fraction]);

  const pedStatus = walkActive
    ? { text: 'WALK NOW', cls: 'text-[#22c55e] bg-[#22c55e]/10 border-[#22c55e]/40' }
    : controller.pedWait
      ? { text: 'WAITING', cls: 'text-[#f5b800] bg-[#f5b800]/10 border-[#f5b800]/40' }
      : { text: 'IDLE (-)', cls: 'text-[#9ca3af] bg-[#111317] border-[#262b36]' };

  return (
    <section
      aria-label="Controller Status"
      className="bg-[#161920] border border-[#262b36] rounded-md p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between border-b border-[#262b36] pb-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-widest text-[#f5b800]">
          Controller Telemetry
        </h2>
        <span className={`font-mono text-xs font-bold tracking-wider ${modeInfo.colorClass}`}>
          {modeInfo.text}
        </span>
      </div>

      {/* Phase + Animated Countdown Ring */}
      <div className="flex items-center gap-3.5 bg-[#111317] border border-[#262b36] rounded p-3">
        <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
          <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68">
            <circle
              cx="34"
              cy="34"
              r={RING_RADIUS}
              fill="none"
              stroke="#262b36"
              strokeWidth="5"
            />
            <circle
              ref={ringRef}
              cx="34"
              cy="34"
              r={RING_RADIUS}
              fill="none"
              stroke={controller.mode === Mode.EMERGENCY ? '#ef4444' : '#f5b800'}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE}
            />
          </svg>
          <span className="absolute font-mono text-base font-bold text-[#e6e8ec]">
            {showTimer ? `${controller.timer}s` : '--'}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-wider text-[#9ca3af]">
            Phase {controller.phase}
          </div>
          <div className="font-display text-xl font-bold tracking-wide text-[#e6e8ec] truncate">
            {controller.mode === Mode.EMERGENCY
              ? 'Emergency All Red'
              : controller.mode === Mode.NIGHT
                ? 'Night Flash Yellow'
                : phaseMeta.name}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${pedStatus.cls}`}>
              PED: {pedStatus.text}
            </span>
          </div>
        </div>
      </div>

      {/* Signal Head Mirrors */}
      <div className="grid grid-cols-2 gap-2">
        <LampDot lamp={lamps.ns} label="NS" />
        <LampDot lamp={lamps.ew} label="EW" />
      </div>

      {/* Counters mirroring 8086 assembly + Cars Passed */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2 text-xs">
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Green Time</div>
          <div className="font-mono text-sm font-bold text-[#e6e8ec]">{controller.greenTime}s</div>
        </div>
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Cycles</div>
          <div className="font-mono text-sm font-bold text-[#e6e8ec]">{controller.cycleCount}</div>
        </div>
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Crossings</div>
          <div className="font-mono text-sm font-bold text-[#e6e8ec]">{controller.pedCount}</div>
        </div>
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Emergencies</div>
          <div className="font-mono text-sm font-bold text-[#e6e8ec]">{controller.emergCount}</div>
        </div>
        <div className="bg-[#111317] border border-[#262b36] rounded px-2.5 py-1.5 col-span-2 sm:col-span-2 lg:col-span-2 xl:col-span-2">
          <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">Cars Passed</div>
          <div className="font-mono text-sm font-bold text-[#f5b800]">{carsPassed}</div>
        </div>
      </div>
    </section>
  );
}
