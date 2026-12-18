/**
 * PixiJS Pedestrian Sprite
 *
 * Gathers at kerbs with a subtle idle bob, and crosses along the zebra
 * crosswalk ONLY during Phase 6 (Walk) when no cars are in the intersection.
 */

import { Container, Graphics } from 'pixi.js';

const JACKET_COLORS = [0x38bdf8, 0xf472b6, 0xa78bfa, 0x34d399, 0xfbbf24, 0xf87171];

interface CrossingRoute {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

const ROUTES: CrossingRoute[] = [
  // North crosswalk: West -> East and East -> West
  { startX: 364, startY: 221, endX: 540, endY: 221 },
  { startX: 540, startY: 221, endX: 364, endY: 221 },
  // South crosswalk: West -> East and East -> West
  { startX: 364, startY: 418, endX: 540, endY: 418 },
  { startX: 540, startY: 418, endX: 364, endY: 418 },
  // West crosswalk: North -> South and South -> North
  { startX: 351, startY: 236, endX: 351, endY: 406 },
  { startX: 351, startY: 406, endX: 351, endY: 236 },
  // East crosswalk: North -> South and South -> North
  { startX: 549, startY: 236, endX: 549, endY: 406 },
  { startX: 549, startY: 406, endX: 549, endY: 236 },
];

export type PedState = 'waiting' | 'crossing' | 'done';

export class Pedestrian {
  public readonly container = new Container();
  public state: PedState = 'waiting';

  private route: CrossingRoute;
  private x: number;
  private y: number;
  private speed: number;
  private animTime = Math.random() * 10;
  private bodyGroup = new Container();
  private leftFoot: Graphics;
  private rightFoot: Graphics;

  constructor() {
    this.route = ROUTES[Math.floor(Math.random() * ROUTES.length)];
    const jitterX = (Math.random() - 0.5) * 10;
    const jitterY = (Math.random() - 0.5) * 10;
    this.x = this.route.startX + jitterX;
    this.y = this.route.startY + jitterY;
    this.speed = 42 + Math.random() * 14;

    const dx = this.route.endX - this.route.startX;
    const dy = this.route.endY - this.route.startY;
    this.container.rotation = Math.atan2(dy, dx);

    const jacket = JACKET_COLORS[Math.floor(Math.random() * JACKET_COLORS.length)];

    // Shadow
    const shadow = new Graphics();
    shadow.circle(1, 2, 6.5);
    shadow.fill({ color: 0x000000, alpha: 0.3 });
    this.container.addChild(shadow);

    // Animated feet
    this.leftFoot = new Graphics();
    this.leftFoot.circle(0, -3, 2.2);
    this.leftFoot.fill({ color: 0x0f172a });
    this.bodyGroup.addChild(this.leftFoot);

    this.rightFoot = new Graphics();
    this.rightFoot.circle(0, 3, 2.2);
    this.rightFoot.fill({ color: 0x0f172a });
    this.bodyGroup.addChild(this.rightFoot);

    // Shoulders / torso
    const torso = new Graphics();
    torso.roundRect(-3.5, -5.5, 7, 11, 3);
    torso.fill({ color: jacket });
    this.bodyGroup.addChild(torso);

    // Head
    const head = new Graphics();
    head.circle(0.5, 0, 3.6);
    head.fill({ color: 0xfde68a });
    head.stroke({ color: 0x1e293b, width: 1 });
    this.bodyGroup.addChild(head);

    this.container.addChild(this.bodyGroup);
    this.container.position.set(this.x, this.y);
  }

  update(dt: number, walkActive: boolean, carsInJunction: boolean, reducedMotion: boolean): void {
    this.animTime += dt;

    if (this.state === 'waiting') {
      if (walkActive && !carsInJunction) {
        this.state = 'crossing';
      } else {
        // Gentle idle breathing
        if (!reducedMotion) {
          const idleScale = 1 + Math.sin(this.animTime * 2.5) * 0.04;
          this.bodyGroup.scale.set(idleScale);
        }
        this.leftFoot.x = 0;
        this.rightFoot.x = 0;
        return;
      }
    }

    if (this.state === 'crossing') {
      const dx = this.route.endX - this.x;
      const dy = this.route.endY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 3) {
        this.state = 'done';
        return;
      }

      const step = Math.min(dist, this.speed * dt);
      this.x += (dx / dist) * step;
      this.y += (dy / dist) * step;
      this.container.position.set(this.x, this.y);

      if (!reducedMotion) {
        const stride = Math.sin(this.animTime * 11) * 3.2;
        this.leftFoot.x = stride;
        this.rightFoot.x = -stride;
        this.bodyGroup.scale.set(1 + Math.abs(Math.sin(this.animTime * 11)) * 0.06);
      }
    }
  }
}
