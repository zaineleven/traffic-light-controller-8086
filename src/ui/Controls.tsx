import { type LocalCommand, Mode } from '../engine/controller';
import { useIntersectionStore } from '../state/store';

interface ControlBtn {
  cmd: LocalCommand;
  keyLabel: string;
  label: string;
  variant: 'auto' | 'manual' | 'next' | 'ped' | 'emergency' | 'night' | 'green' | 'reset';
}

const BUTTONS: ControlBtn[] = [
  { cmd: 'A', keyLabel: 'A', label: 'Auto', variant: 'auto' },
  { cmd: 'M', keyLabel: 'M', label: 'Manual', variant: 'manual' },
  { cmd: 'N', keyLabel: 'N', label: 'Next Phase', variant: 'next' },
  { cmd: 'P', keyLabel: 'P', label: 'Pedestrian', variant: 'ped' },
  { cmd: 'E', keyLabel: 'E', label: 'Emergency', variant: 'emergency' },
  { cmd: 'F', keyLabel: 'F', label: 'Night Mode', variant: 'night' },
  { cmd: '+', keyLabel: '+', label: 'Green +1s', variant: 'green' },
  { cmd: '-', keyLabel: '-', label: 'Green -1s', variant: 'green' },
  { cmd: 'R', keyLabel: 'R', label: 'Reset Stats', variant: 'reset' },
];

const VARIANT_CLASSES: Record<ControlBtn['variant'], { idle: string; active: string }> = {
  auto: {
    idle: 'bg-[#192220] border-[#264136] text-[#d1fae5] hover:border-[#22c55e] hover:bg-[#1e2e28]',
    active: 'bg-[#22c55e]/20 border-[#22c55e] text-[#4ade80] shadow-[0_0_12px_rgba(34,197,94,0.2)]',
  },
  manual: {
    idle: 'bg-[#17212b] border-[#263a4f] text-[#e0f2fe] hover:border-[#38bdf8] hover:bg-[#1b2b3b]',
    active: 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#7dd3fc] shadow-[0_0_12px_rgba(56,189,248,0.2)]',
  },
  next: {
    idle: 'bg-[#1a1f2e] border-[#2c3654] text-[#e0e7ff] hover:border-[#818cf8] hover:bg-[#22293e]',
    active: 'bg-[#6366f1]/25 border-[#818cf8] text-[#a5b4fc]',
  },
  ped: {
    idle: 'bg-[#231f16] border-[#423820] text-[#fef3c7] hover:border-[#f5b800] hover:bg-[#2d271a]',
    active: 'bg-[#f5b800]/20 border-[#f5b800] text-[#fcd34d] shadow-[0_0_12px_rgba(245,184,0,0.22)]',
  },
  emergency: {
    idle: 'bg-[#26171a] border-[#4a2228] text-[#fee2e2] hover:border-[#ef4444] hover:bg-[#331c20]',
    active: 'bg-[#ef4444]/20 border-[#ef4444] text-[#f87171] shadow-[0_0_12px_rgba(239,68,68,0.25)]',
  },
  night: {
    idle: 'bg-[#1f1b2c] border-[#382f52] text-[#ede9fe] hover:border-[#a78bfa] hover:bg-[#28223a]',
    active: 'bg-[#a78bfa]/20 border-[#a78bfa] text-[#c4b5fd] shadow-[0_0_12px_rgba(167,139,250,0.2)]',
  },
  green: {
    idle: 'bg-[#162324] border-[#233d40] text-[#ccfbf1] hover:border-[#2dd4bf] hover:bg-[#1b2d2f]',
    active: 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#5eead4]',
  },
  reset: {
    idle: 'bg-[#1e222b] border-[#333a48] text-[#e6e8ec] hover:border-[#94a3b8] hover:bg-[#262b36]',
    active: 'bg-[#262b36] border-[#94a3b8] text-[#e6e8ec]',
  },
};

export function Controls() {
  const controller = useIntersectionStore((s) => s.controller);
  const backendConnected = useIntersectionStore((s) => s.backendConnected);
  const sendCommand = useIntersectionStore((s) => s.sendCommand);

  return (
    <section
      aria-label="Traffic Controller Controls"
      className="bg-[#161920] border border-[#2a303d] rounded-md p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between border-b border-[#262b36] pb-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-widest text-[#f5b800]">
          Signal Controls
        </h2>
        <span className="font-mono text-[11px] text-[#9ca3af]">
          {backendConnected ? 'C++ API Ready' : 'Waiting for API'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {BUTTONS.map((btn) => {
          const isActiveMode =
            (btn.cmd === 'A' && controller.mode === Mode.AUTO) ||
            (btn.cmd === 'M' && controller.mode === Mode.MANUAL) ||
            (btn.cmd === 'E' && controller.mode === Mode.EMERGENCY) ||
            (btn.cmd === 'F' && controller.mode === Mode.NIGHT) ||
            (btn.cmd === 'P' && controller.pedWait);

          const styleSet = VARIANT_CLASSES[btn.variant];
          const cls = isActiveMode ? styleSet.active : styleSet.idle;

          return (
            <button
              key={btn.cmd}
              type="button"
              disabled={!backendConnected}
              onClick={() => void sendCommand(btn.cmd)}
              className={`flex flex-col items-start justify-between p-2 rounded border text-left transition-all cursor-pointer active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b800] ${cls}`}
            >
              <kbd className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0e1014]/80 border border-white/10 text-[#f5b800]">
                {btn.keyLabel}
              </kbd>
              <span className="text-xs font-semibold mt-1.5 leading-tight">{btn.label}</span>
            </button>
          );
        })}
      </div>

      {/* Keyboard Legend */}
      <p className="text-[11px] text-[#9ca3af] leading-relaxed">
        Keys: <span className="font-mono text-[#4ade80]">A</span> Auto ·{' '}
        <span className="font-mono text-[#7dd3fc]">M</span> Manual ·{' '}
        <span className="font-mono text-[#a5b4fc]">N</span> Next ·{' '}
        <span className="font-mono text-[#f87171]">E</span> Emergency ·{' '}
        <span className="font-mono text-[#fcd34d]">P</span> Ped ·{' '}
        <span className="font-mono text-[#c4b5fd]">F</span> Night ·{' '}
        <span className="font-mono text-[#5eead4]">+/-</span> Green ·{' '}
        <span className="font-mono text-[#e6e8ec]">R</span> Reset
      </p>
    </section>
  );
}
