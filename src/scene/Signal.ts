/**
 * PixiJS Traffic Signal & Pedestrian Signal Heads
 *
 * Renders 4 vertical R/Y/G traffic signal heads (one per approach) with
 * realistic housing and glow, plus 4 pedestrian Walk / Don't-Walk indicators.
 */

import { Container, Graphics } from 'pixi.js';
import { Lamp } from '../engine/controller';

interface LampSet {
  red: Graphics;
  yellow: Graphics;
  green: Graphics;
  redGlow: Graphics;
  yellowGlow: Graphics;
  greenGlow: Graphics;
}

interface PedSignal {
  bg: Graphics;
  walkDot: Graphics;
  stopDot: Graphics;
}

export class SignalManager {
  public readonly container = new Container();
  private nsHeads: LampSet[] = [];
  private ewHeads: LampSet[] = [];
  private pedSignals: PedSignal[] = [];

  constructor() {
    // 4 approach signal heads placed at the kerb corners
    // Northbound & Southbound approaches
    this.nsHeads.push(this.createTrafficHead(356, 178)); // SB (top-left)
    this.nsHeads.push(this.createTrafficHead(544, 462)); // NB (bottom-right)

    // Eastbound & Westbound approaches
    this.ewHeads.push(this.createTrafficHead(308, 422)); // EB (bottom-left)
    this.ewHeads.push(this.createTrafficHead(592, 218)); // WB (top-right)

    // 4 pedestrian walk/don't-walk indicators near the 4 crosswalks
    this.pedSignals.push(this.createPedSignal(362, 222)); // NW
    this.pedSignals.push(this.createPedSignal(538, 222)); // NE
    this.pedSignals.push(this.createPedSignal(362, 418)); // SW
    this.pedSignals.push(this.createPedSignal(538, 418)); // SE
  }

  private createTrafficHead(x: number, y: number): LampSet {
    const head = new Container();
    head.position.set(x, y);

    // Pole shadow & housing
    const housing = new Graphics();
    housing.roundRect(-11, -28, 22, 56, 5);
    housing.fill({ color: 0x14171d });
    housing.stroke({ color: 0x3b4252, width: 1.5 });
    head.addChild(housing);

    const makeLamp = (ly: number, color: number) => {
      const glow = new Graphics();
      glow.circle(0, ly, 15);
      glow.fill({ color, alpha: 0.35 });
      glow.visible = false;
      head.addChild(glow);

      const bulb = new Graphics();
      bulb.circle(0, ly, 6);
      bulb.fill({ color });
      bulb.alpha = 0.18;
      head.addChild(bulb);

      return { bulb, glow };
    };

    const r = makeLamp(-17, 0xef4444);
    const yl = makeLamp(0, 0xf59e0b);
    const g = makeLamp(17, 0x22c55e);

    this.container.addChild(head);

    return {
      red: r.bulb,
      yellow: yl.bulb,
      green: g.bulb,
      redGlow: r.glow,
      yellowGlow: yl.glow,
      greenGlow: g.glow,
    };
  }

  private createPedSignal(x: number, y: number): PedSignal {
    const group = new Container();
    group.position.set(x, y);

    const bg = new Graphics();
    bg.roundRect(-9, -9, 18, 18, 4);
    bg.fill({ color: 0x14171d });
    bg.stroke({ color: 0x3b4252, width: 1 });
    group.addChild(bg);

    const walkDot = new Graphics();
    walkDot.circle(0, 0, 5);
    walkDot.fill({ color: 0x22c55e });
    walkDot.visible = false;
    group.addChild(walkDot);

    const stopDot = new Graphics();
    stopDot.rect(-4, -1.5, 8, 3);
    stopDot.fill({ color: 0xef4444 });
    stopDot.visible = true;
    group.addChild(stopDot);

    this.container.addChild(group);
    return { bg, walkDot, stopDot };
  }

  private applyLamp(set: LampSet, active: Lamp): void {
    const isRed = active === Lamp.RED;
    const isYellow = active === Lamp.YELLOW;
    const isGreen = active === Lamp.GREEN;

    set.red.alpha = isRed ? 1 : 0.16;
    set.redGlow.visible = isRed;

    set.yellow.alpha = isYellow ? 1 : 0.16;
    set.yellowGlow.visible = isYellow;

    set.green.alpha = isGreen ? 1 : 0.16;
    set.greenGlow.visible = isGreen;
  }

  update(nsLamp: Lamp, ewLamp: Lamp, walkActive: boolean): void {
    for (const h of this.nsHeads) {
      this.applyLamp(h, nsLamp);
    }
    for (const h of this.ewHeads) {
      this.applyLamp(h, ewLamp);
    }
    for (const p of this.pedSignals) {
      p.walkDot.visible = walkActive;
      p.stopDot.visible = !walkActive;
    }
  }
}
