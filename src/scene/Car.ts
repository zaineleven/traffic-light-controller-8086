/**
 * PixiJS Car Sprite & Physics
 *
 * Handles smooth acceleration, braking, brake-light illumination,
 * night-mode headlight cones, safe queueing behind lead vehicles,
 * and stop-line compliance.
 */

import { Container, Graphics } from 'pixi.js';
import {
  type Direction,
  LANE_EB_Y,
  LANE_NB_X,
  LANE_SB_X,
  LANE_WB_Y,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STOP_EB_X,
  STOP_NB_Y,
  STOP_SB_Y,
  STOP_WB_X,
} from './trafficRules';

const CAR_COLORS = [
  0x3b82f6, // cobalt
  0xe2e8f0, // pearl
  0xef4444, // crimson
  0xf59e0b, // taxi amber
  0x10b981, // emerald
  0x94a3b8, // silver
  0xf97316, // burnt orange
  0x6366f1, // indigo
];

export const CAR_LENGTH = 44;
export const CAR_WIDTH = 24;
const SAFE_GAP = 16;

export class Car {
  public readonly container = new Container();
  public readonly dir: Direction;
  public x: number;
  public y: number;
  public speed = 0;
  public maxSpeed: number;
  public passed = false;

  private brakeLeft: Graphics;
  private brakeRight: Graphics;
  private headlights: Graphics;

  constructor(dir: Direction) {
    this.dir = dir;
    this.maxSpeed = 125 + Math.random() * 25; // px/sec

    // Spawn at edge of screen in the correct right-hand lane
    switch (dir) {
      case 'S':
        this.x = LANE_SB_X;
        this.y = -CAR_LENGTH;
        this.container.rotation = Math.PI / 2;
        break;
      case 'N':
        this.x = LANE_NB_X;
        this.y = SCENE_HEIGHT + CAR_LENGTH;
        this.container.rotation = -Math.PI / 2;
        break;
      case 'E':
        this.x = -CAR_LENGTH;
        this.y = LANE_EB_Y;
        this.container.rotation = 0;
        break;
      case 'W':
        this.x = SCENE_WIDTH + CAR_LENGTH;
        this.y = LANE_WB_Y;
        this.container.rotation = Math.PI;
        break;
    }

    const color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];

    // Headlight cones (visible in night mode)
    this.headlights = new Graphics();
    this.headlights.moveTo(CAR_LENGTH / 2 - 2, -8);
    this.headlights.lineTo(CAR_LENGTH / 2 + 85, -28);
    this.headlights.lineTo(CAR_LENGTH / 2 + 85, 28);
    this.headlights.lineTo(CAR_LENGTH / 2 - 2, 8);
    this.headlights.closePath();
    this.headlights.fill({ color: 0xfef3c7, alpha: 0.22 });
    this.headlights.visible = false;
    this.container.addChild(this.headlights);

    // Soft shadow
    const shadow = new Graphics();
    shadow.roundRect(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 6);
    shadow.fill({ color: 0x000000, alpha: 0.35 });
    this.container.addChild(shadow);

    // Car body (oriented facing +X in local space)
    const body = new Graphics();
    body.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
    body.fill({ color });
    body.stroke({ color: 0x0f172a, width: 1.5 });
    this.container.addChild(body);

    // Cabin / windshield
    const cabin = new Graphics();
    cabin.roundRect(-10, -CAR_WIDTH / 2 + 3, 22, CAR_WIDTH - 6, 4);
    cabin.fill({ color: 0x1e293b, alpha: 0.85 });
    this.container.addChild(cabin);

    // Front headlights (tiny dots)
    const frontLights = new Graphics();
    frontLights.circle(CAR_LENGTH / 2 - 2, -7, 2);
    frontLights.circle(CAR_LENGTH / 2 - 2, 7, 2);
    frontLights.fill({ color: 0xfef08a });
    this.container.addChild(frontLights);

    // Brake lights
    this.brakeLeft = new Graphics();
    this.brakeLeft.rect(-CAR_LENGTH / 2, -9, 3, 5);
    this.brakeLeft.fill({ color: 0xff2a2a });
    this.brakeLeft.alpha = 0.25;
    this.container.addChild(this.brakeLeft);

    this.brakeRight = new Graphics();
    this.brakeRight.rect(-CAR_LENGTH / 2, 4, 3, 5);
    this.brakeRight.fill({ color: 0xff2a2a });
    this.brakeRight.alpha = 0.25;
    this.container.addChild(this.brakeRight);

    this.container.position.set(this.x, this.y);
  }

  /**
   * Coordinate along the travel axis (increases as car moves forward).
   */
  get progress(): number {
    switch (this.dir) {
      case 'S': return this.y;
      case 'N': return -this.y;
      case 'E': return this.x;
      case 'W': return -this.x;
    }
  }

  /**
   * Stop line coordinate along the travel axis.
   */
  private get stopLineProgress(): number {
    switch (this.dir) {
      case 'S': return STOP_SB_Y;
      case 'N': return -STOP_NB_Y;
      case 'E': return STOP_EB_X;
      case 'W': return -STOP_WB_X;
    }
  }

  /**
   * Front bumper coordinate along the travel axis.
   */
  private get frontBumper(): number {
    return this.progress + CAR_LENGTH / 2;
  }

  isInsideIntersection(): boolean {
    return this.x > 330 && this.x < 570 && this.y > 200 && this.y < 440;
  }

  isOffScreen(): boolean {
    return (
      this.x < -CAR_LENGTH * 2 ||
      this.x > SCENE_WIDTH + CAR_LENGTH * 2 ||
      this.y < -CAR_LENGTH * 2 ||
      this.y > SCENE_HEIGHT + CAR_LENGTH * 2
    );
  }

  update(
    dt: number,
    canProceed: boolean,
    nightMode: boolean,
    leadCar: Car | null
  ): void {
    this.headlights.visible = nightMode;

    const effectiveMax = nightMode ? this.maxSpeed * 0.58 : this.maxSpeed;
    let targetSpeed = effectiveMax;

    // 1. Check distance to stop line if we haven't crossed it yet
    const distToStop = this.stopLineProgress - this.frontBumper;
    if (!canProceed && distToStop >= -2) {
      if (distToStop <= 2) {
        targetSpeed = 0;
      } else if (distToStop < 95) {
        targetSpeed = Math.min(targetSpeed, (distToStop / 95) * effectiveMax);
      }
    }

    // 2. Check distance to lead car in same lane (no overlaps ever)
    if (leadCar) {
      const gap = leadCar.progress - CAR_LENGTH / 2 - this.frontBumper;
      if (gap <= SAFE_GAP) {
        targetSpeed = 0;
      } else if (gap < SAFE_GAP + 80) {
        const ratio = (gap - SAFE_GAP) / 80;
        targetSpeed = Math.min(targetSpeed, ratio * effectiveMax);
      }
    }

    // Smooth acceleration / braking
    const braking = targetSpeed < this.speed - 2 || targetSpeed === 0;
    const accel = braking ? 260 : 140;
    if (this.speed < targetSpeed) {
      this.speed = Math.min(targetSpeed, this.speed + accel * dt);
    } else if (this.speed > targetSpeed) {
      this.speed = Math.max(targetSpeed, this.speed - accel * dt);
    }

    // Brake light illumination
    const brakeAlpha = braking || this.speed < 8 ? 1 : 0.25;
    this.brakeLeft.alpha = brakeAlpha;
    this.brakeRight.alpha = brakeAlpha;

    // Move along direction
    const move = this.speed * dt;
    switch (this.dir) {
      case 'S': this.y += move; break;
      case 'N': this.y -= move; break;
      case 'E': this.x += move; break;
      case 'W': this.x -= move; break;
    }

    // Clamp so we never overlap lead car even on frame spikes
    if (leadCar) {
      const maxFront = leadCar.progress - CAR_LENGTH / 2 - SAFE_GAP;
      const curFront = this.frontBumper;
      if (curFront > maxFront) {
        const excess = curFront - maxFront;
        switch (this.dir) {
          case 'S': this.y -= excess; break;
          case 'N': this.y += excess; break;
          case 'E': this.x -= excess; break;
          case 'W': this.x += excess; break;
        }
        this.speed = Math.min(this.speed, leadCar.speed);
      }
    }

    this.container.position.set(this.x, this.y);
  }
}
