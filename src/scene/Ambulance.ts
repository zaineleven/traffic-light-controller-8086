/**
 * PixiJS Emergency Ambulance
 *
 * Enters and drives smoothly through the intersection during Emergency mode
 * while all other vehicles remain stopped at red lights.
 */

import { Container, Graphics } from 'pixi.js';
import { LANE_EB_Y, SCENE_WIDTH } from './trafficRules';

export class Ambulance {
  public readonly container = new Container();
  private x = -70;
  private y = LANE_EB_Y;
  private speed = 210;
  private flashTimer = 0;
  private redBeacon: Graphics;
  private blueBeacon: Graphics;
  private redGlow: Graphics;
  private blueGlow: Graphics;

  constructor() {
    // Soft shadow
    const shadow = new Graphics();
    shadow.roundRect(-28, -14, 56, 28, 6);
    shadow.fill({ color: 0x000000, alpha: 0.4 });
    this.container.addChild(shadow);

    // White ambulance body
    const body = new Graphics();
    body.roundRect(-28, -13, 56, 26, 5);
    body.fill({ color: 0xf8fafc });
    body.stroke({ color: 0x1e293b, width: 1.5 });
    this.container.addChild(body);

    // Red stripe & medical cross
    const stripe = new Graphics();
    stripe.rect(-26, -3, 36, 6);
    stripe.fill({ color: 0xef4444 });
    this.container.addChild(stripe);

    const crossV = new Graphics();
    crossV.rect(-12, -8, 4, 16);
    crossV.fill({ color: 0xef4444 });
    this.container.addChild(crossV);

    // Windshield
    const windshield = new Graphics();
    windshield.roundRect(12, -10, 9, 20, 2);
    windshield.fill({ color: 0x1e293b });
    this.container.addChild(windshield);

    // Flashing beacons + glow
    this.redGlow = new Graphics();
    this.redGlow.circle(4, -7, 18);
    this.redGlow.fill({ color: 0xef4444, alpha: 0.4 });
    this.container.addChild(this.redGlow);

    this.blueGlow = new Graphics();
    this.blueGlow.circle(4, 7, 18);
    this.blueGlow.fill({ color: 0x3b82f6, alpha: 0.4 });
    this.container.addChild(this.blueGlow);

    this.redBeacon = new Graphics();
    this.redBeacon.circle(4, -7, 3.5);
    this.redBeacon.fill({ color: 0xef4444 });
    this.container.addChild(this.redBeacon);

    this.blueBeacon = new Graphics();
    this.blueBeacon.circle(4, 7, 3.5);
    this.blueBeacon.fill({ color: 0x3b82f6 });
    this.container.addChild(this.blueBeacon);

    this.container.position.set(this.x, this.y);
  }

  reset(): void {
    this.x = -70;
    this.y = LANE_EB_Y;
    this.container.position.set(this.x, this.y);
  }

  update(dt: number, active: boolean): void {
    this.container.visible = active || this.x > -60;
    if (!this.container.visible) return;

    this.flashTimer += dt;
    const redOn = Math.floor(this.flashTimer * 8) % 2 === 0;
    this.redBeacon.alpha = redOn ? 1 : 0.2;
    this.redGlow.visible = redOn;
    this.blueBeacon.alpha = !redOn ? 1 : 0.2;
    this.blueGlow.visible = !redOn;

    this.x += this.speed * dt;
    if (this.x > SCENE_WIDTH + 80) {
      if (active) {
        this.x = -70;
      } else {
        this.x = -70;
        this.container.visible = false;
      }
    }
    this.container.position.set(this.x, this.y);
  }
}
