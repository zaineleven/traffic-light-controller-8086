/**
 * Assembly Stream Simulator
 *
 * Emits a scripted sequence of protocol bytes through the exact same parser
 * used by the real Web Serial assembly link, allowing full pipeline demos
 * without DOSBox-X or com0com.
 */

interface ScriptStep {
  byte: string;
  delayMs: number;
}

const SCRIPT: ScriptStep[] = [
  { byte: 'A', delayMs: 200 },
  { byte: '0', delayMs: 4000 }, // NS Green
  { byte: 'P', delayMs: 2000 }, // Pedestrian request arrives during NS Green
  { byte: '1', delayMs: 3000 }, // NS Yellow
  { byte: '2', delayMs: 2000 }, // All Red
  { byte: '6', delayMs: 5000 }, // Pedestrian Walk
  { byte: '3', delayMs: 4000 }, // EW Green
  { byte: '4', delayMs: 3000 }, // EW Yellow
  { byte: '5', delayMs: 2000 }, // All Red (1 cycle completed)
  { byte: 'E', delayMs: 4500 }, // Emergency mode (ambulance passes)
  { byte: '5', delayMs: 100 },  // Leave special -> phase 5
  { byte: 'A', delayMs: 2000 }, // Back to Auto
  { byte: 'F', delayMs: 5000 }, // Night flashing yellow
  { byte: '5', delayMs: 100 },  // Leave special -> phase 5
  { byte: 'A', delayMs: 2000 }, // Back to Auto
];

export class AssemblySimulator {
  private timerId: number | null = null;
  private index = 0;
  private running = false;

  start(onByte: (ch: string) => void): void {
    this.stop();
    this.running = true;
    this.index = 0;
    this.scheduleNext(onByte);
  }

  private scheduleNext(onByte: (ch: string) => void): void {
    if (!this.running) return;
    const step = SCRIPT[this.index];
    onByte(step.byte);
    this.index = (this.index + 1) % SCRIPT.length;
    this.timerId = window.setTimeout(() => {
      this.scheduleNext(onByte);
    }, step.delayMs);
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }
}
