/**
 * PixiJS v8 Intersection Scene
 *
 * Renders the 900x640 top-down 4-way intersection:
 * - Pavement corners, minimalist buildings, trees with soft shadows
 * - Asphalt roads (NS & EW, 2 lanes each, right-hand traffic), dashed center lines,
 *   white stop lines, zebra crosswalks on all 4 arms
 * - Up to 24 cars & 12 pedestrians at 60 fps
 * - Emergency ambulance & pulsing red border
 * - Smooth night-mode dark blue tint
 * - Fixed 1-second accumulator for the controller state machine (zero setInterval drift)
 */

import { Application, Container, Graphics, Text } from 'pixi.js';
import { Mode, getLamps } from '../engine/controller';
import { useIntersectionStore } from '../state/store';
import { Ambulance } from './Ambulance';
import { Car } from './Car';
import { Pedestrian } from './Pedestrian';
import { SignalManager } from './Signal';
import {
  CROSSWALK_E,
  CROSSWALK_N,
  CROSSWALK_S,
  CROSSWALK_W,
  CX,
  CY,
  type Direction,
  EW_BOTTOM,
  EW_TOP,
  NS_LEFT,
  NS_RIGHT,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STOP_EB_X,
  STOP_NB_Y,
  STOP_SB_Y,
  STOP_WB_X,
  canApproachProceed,
  canPedestriansCross,
} from './trafficRules';

const MAX_CARS = 24;
const MAX_PEDS = 12;

export class IntersectionScene {
  private app: Application | null = null;
  private cars: Car[] = [];
  private peds: Pedestrian[] = [];
  private signals = new SignalManager();
  private ambulance = new Ambulance();

  private carLayer = new Container();
  private pedLayer = new Container();
  private nightOverlay = new Graphics();
  private emergencyBorder = new Graphics();

  private carSpawnTimer = 0.5;
  private pedSpawnTimer = 1.2;
  private oneSecondAcc = 0;
  private nightAlpha = 0;
  private emergPulseTime = 0;
  private lastPedTrigger = 0;
  private wasEmergency = false;
  private destroyed = false;

  async mount(host: HTMLElement): Promise<void> {
    const app = new Application();
    await app.init({
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
      backgroundColor: 0x161920,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    app.canvas.style.width = '100%';
    app.canvas.style.height = 'auto';
    app.canvas.style.display = 'block';
    host.appendChild(app.canvas);

    this.buildEnvironment(app);
    app.stage.addChild(this.carLayer);
    app.stage.addChild(this.pedLayer);
    app.stage.addChild(this.ambulance.container);
    app.stage.addChild(this.signals.container);

    // Night mode dark blue tint overlay
    this.nightOverlay.rect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
    this.nightOverlay.fill({ color: 0x060b1e });
    this.nightOverlay.alpha = 0;
    app.stage.addChild(this.nightOverlay);

    // Emergency pulsing border
    this.emergencyBorder.rect(3, 3, SCENE_WIDTH - 6, SCENE_HEIGHT - 6);
    this.emergencyBorder.stroke({ color: 0xef4444, width: 6 });
    this.emergencyBorder.alpha = 0;
    app.stage.addChild(this.emergencyBorder);

    // Seed initial cars and pedestrians so the intersection feels alive immediately
    this.spawnCar('S');
    this.spawnCar('N');
    this.spawnCar('E');
    this.spawnCar('W');
    this.spawnPedestrian();
    this.spawnPedestrian();

    this.lastPedTrigger = useIntersectionStore.getState().pedestrianSpawnTrigger;

    app.ticker.add((ticker) => {
      const dt = Math.min(ticker.deltaMS / 1000, 0.1);
      this.update(dt);
    });
  }

  private buildEnvironment(app: Application): void {
    const env = new Graphics();

    // Grass / urban block base
    env.rect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
    env.fill({ color: 0x1d2b24 });

    // Warm paved sidewalk corners with kerb borders
    const corners = [
      { x: 0, y: 0, w: NS_LEFT, h: EW_TOP },
      { x: NS_RIGHT, y: 0, w: SCENE_WIDTH - NS_RIGHT, h: EW_TOP },
      { x: 0, y: EW_BOTTOM, w: NS_LEFT, h: SCENE_HEIGHT - EW_BOTTOM },
      { x: NS_RIGHT, y: EW_BOTTOM, w: SCENE_WIDTH - NS_RIGHT, h: SCENE_HEIGHT - EW_BOTTOM },
    ];
    for (const c of corners) {
      env.rect(c.x, c.y, c.w, c.h);
      env.fill({ color: 0x2b313c });
      env.stroke({ color: 0x475569, width: 2 });
    }

    // Helper for drawing a colorful shop building with striped awning
    const drawShop = (
      x: number,
      y: number,
      w: number,
      h: number,
      wallColor: number,
      roofColor: number,
      awningColor: number,
      awningEdge: 'bottom' | 'top' | 'left' | 'right'
    ) => {
      // Soft drop shadow
      env.roundRect(x + 6, y + 6, w, h, 6);
      env.fill({ color: 0x000000, alpha: 0.32 });

      // Building body
      env.roundRect(x, y, w, h, 6);
      env.fill({ color: wallColor });
      env.stroke({ color: 0x0f172a, width: 1.5 });

      // Roof inset
      env.roundRect(x + 8, y + 8, w - 16, h - 16, 4);
      env.fill({ color: roofColor });

      // Striped market/shop awning
      const stripeCount = 5;
      if (awningEdge === 'bottom' || awningEdge === 'top') {
        const ay = awningEdge === 'bottom' ? y + h - 4 : y - 8;
        const sw = w / stripeCount;
        for (let i = 0; i < stripeCount; i++) {
          env.rect(x + i * sw, ay, sw, 12);
          env.fill({ color: i % 2 === 0 ? awningColor : 0xf8fafc });
        }
      } else {
        const ax = awningEdge === 'right' ? x + w - 4 : x - 8;
        const sh = h / stripeCount;
        for (let i = 0; i < stripeCount; i++) {
          env.rect(ax, y + i * sh, 12, sh);
          env.fill({ color: i % 2 === 0 ? awningColor : 0xf8fafc });
        }
      }
    };

    // Helper for colorful market stall canopies
    const drawStall = (x: number, y: number, w: number, h: number, c1: number, c2: number) => {
      env.roundRect(x + 3, y + 4, w, h, 4);
      env.fill({ color: 0x000000, alpha: 0.28 });
      const cols = 4;
      const cw = w / cols;
      for (let i = 0; i < cols; i++) {
        env.rect(x + i * cw, y, cw, h);
        env.fill({ color: i % 2 === 0 ? c1 : c2 });
      }
      env.roundRect(x, y, w, h, 3);
      env.stroke({ color: 0x0f172a, width: 1.2 });
    };

    // 1. TOP-LEFT CORNER: Street Market & Bazaar
    drawShop(18, 18, 165, 92, 0x9a3412, 0xc2410c, 0xf59e0b, 'bottom'); // Spice Bazaar
    drawShop(196, 18, 120, 92, 0x0f766e, 0x14b8a6, 0x2dd4bf, 'bottom'); // Fabric Shop
    // Outdoor market stalls along the avenue
    drawStall(22, 134, 62, 34, 0xef4444, 0xfef2f2); // Red/white produce stall
    drawStall(94, 134, 62, 34, 0x22c55e, 0xf0fdf4); // Green/white veggie stall
    drawStall(166, 134, 62, 34, 0xf59e0b, 0xfffbeb); // Amber/cream fruit stall
    drawStall(238, 134, 62, 34, 0x3b82f6, 0xeff6ff); // Blue/white craft stall

    // 2. TOP-RIGHT CORNER: Café, Bookshop & Pharmacy Row
    drawShop(565, 18, 102, 96, 0xb45309, 0xd97706, 0xfbbf24, 'bottom'); // Corner Café
    drawShop(678, 18, 96, 96, 0x1d4ed8, 0x2563eb, 0x60a5fa, 'bottom');  // Bookshop
    drawShop(785, 18, 96, 96, 0x047857, 0x10b981, 0x34d399, 'bottom');  // Pharmacy
    // Pharmacy cross symbol
    env.rect(828, 52, 10, 26);
    env.fill({ color: 0xf8fafc });
    env.rect(820, 60, 26, 10);
    env.fill({ color: 0xf8fafc });
    // Outdoor café umbrellas
    const umbrellas = [
      { x: 584, y: 146, color: 0xf43f5e },
      { x: 626, y: 146, color: 0xf59e0b },
      { x: 668, y: 146, color: 0x06b6d4 },
    ];
    for (const u of umbrellas) {
      env.circle(u.x + 2, u.y + 3, 13);
      env.fill({ color: 0x000000, alpha: 0.25 });
      env.circle(u.x, u.y, 13);
      env.fill({ color: u.color });
      env.circle(u.x, u.y, 3);
      env.fill({ color: 0xf8fafc });
    }

    // 3. BOTTOM-LEFT CORNER: Tech Store, Boutique & Green Parklet
    drawShop(18, 495, 140, 118, 0x4338ca, 0x4f46e5, 0x38bdf8, 'top'); // Tech & Electronics
    drawShop(170, 495, 125, 118, 0xbe185d, 0xdb2777, 0xf472b6, 'top'); // Boutique
    // Green parklet & flower beds near the corner
    env.roundRect(22, 412, 180, 56, 8);
    env.fill({ color: 0x166534 });
    env.stroke({ color: 0x22c55e, width: 1.5 });
    const flowers = [
      { x: 42, y: 440, c: 0xf43f5e },
      { x: 70, y: 432, c: 0xfacc15 },
      { x: 98, y: 444, c: 0xf472b6 },
      { x: 130, y: 434, c: 0x38bdf8 },
      { x: 162, y: 442, c: 0xfbbf24 },
      { x: 184, y: 432, c: 0xf87171 },
    ];
    for (const fl of flowers) {
      env.circle(fl.x, fl.y, 5);
      env.fill({ color: fl.c });
    }

    // 4. BOTTOM-RIGHT CORNER: Flower Market & Bakery
    drawShop(565, 500, 145, 114, 0x0f766e, 0x0d9488, 0x2dd4bf, 'top'); // Supermart
    drawShop(724, 500, 156, 114, 0x9f1239, 0xe11d48, 0xfb7185, 'top'); // Bakery
    // Flower & fruit market stalls
    drawStall(640, 422, 68, 34, 0xec4899, 0xfdf2f8);
    drawStall(718, 422, 68, 34, 0x84cc16, 0xf7fee7);
    drawStall(796, 422, 68, 34, 0x06b6d4, 0xecfeff);

    // Vibrant green trees with soft shadows
    const trees = [
      { x: 332, y: 82, r: 21 },
      { x: 325, y: 145, r: 16 },
      { x: 548, y: 86, r: 18 },
      { x: 750, y: 158, r: 20 },
      { x: 830, y: 162, r: 18 },
      { x: 256, y: 445, r: 19 },
      { x: 326, y: 552, r: 21 },
      { x: 584, y: 442, r: 18 },
    ];
    for (const t of trees) {
      env.circle(t.x + 4, t.y + 5, t.r);
      env.fill({ color: 0x000000, alpha: 0.28 });
      env.circle(t.x, t.y, t.r);
      env.fill({ color: 0x15803d });
      env.circle(t.x - 3, t.y - 3, t.r * 0.65);
      env.fill({ color: 0x22c55e });
    }

    // Asphalt roads (NS & EW)
    env.rect(NS_LEFT, 0, NS_RIGHT - NS_LEFT, SCENE_HEIGHT);
    env.fill({ color: 0x1b1e24 });
    env.rect(0, EW_TOP, SCENE_WIDTH, EW_BOTTOM - EW_TOP);
    env.fill({ color: 0x1b1e24 });

    // Subtle intersection box
    env.rect(NS_LEFT, EW_TOP, NS_RIGHT - NS_LEFT, EW_BOTTOM - EW_TOP);
    env.fill({ color: 0x1e2229 });

    // Dashed yellow/amber centerlines
    const dashLen = 18;
    const gapLen = 16;
    // NS center line (top & bottom of intersection)
    for (let y = 8; y < CROSSWALK_N.y1 - 14; y += dashLen + gapLen) {
      env.rect(CX - 2, y, 4, dashLen);
      env.fill({ color: 0xf5b800, alpha: 0.75 });
    }
    for (let y = CROSSWALK_S.y2 + 14; y < SCENE_HEIGHT; y += dashLen + gapLen) {
      env.rect(CX - 2, y, 4, dashLen);
      env.fill({ color: 0xf5b800, alpha: 0.75 });
    }
    // EW center line (left & right of intersection)
    for (let x = 8; x < CROSSWALK_W.x1 - 14; x += dashLen + gapLen) {
      env.rect(x, CY - 2, dashLen, 4);
      env.fill({ color: 0xf5b800, alpha: 0.75 });
    }
    for (let x = CROSSWALK_E.x2 + 14; x < SCENE_WIDTH; x += dashLen + gapLen) {
      env.rect(x, CY - 2, dashLen, 4);
      env.fill({ color: 0xf5b800, alpha: 0.75 });
    }

    // White stop lines (right-hand approach lanes)
    env.rect(NS_LEFT + 4, STOP_SB_Y - 3, CX - NS_LEFT - 6, 5);
    env.fill({ color: 0xe2e8f0, alpha: 0.9 });
    env.rect(CX + 2, STOP_NB_Y - 2, NS_RIGHT - CX - 6, 5);
    env.fill({ color: 0xe2e8f0, alpha: 0.9 });
    env.rect(STOP_EB_X - 3, CY + 2, 5, EW_BOTTOM - CY - 6);
    env.fill({ color: 0xe2e8f0, alpha: 0.9 });
    env.rect(STOP_WB_X - 2, EW_TOP + 4, 5, CY - EW_TOP - 6);
    env.fill({ color: 0xe2e8f0, alpha: 0.9 });

    // Zebra crosswalks on all 4 arms
    this.drawZebraH(env, CROSSWALK_N.x1, CROSSWALK_N.x2, CROSSWALK_N.y1, CROSSWALK_N.y2);
    this.drawZebraH(env, CROSSWALK_S.x1, CROSSWALK_S.x2, CROSSWALK_S.y1, CROSSWALK_S.y2);
    this.drawZebraV(env, CROSSWALK_W.x1, CROSSWALK_W.x2, CROSSWALK_W.y1, CROSSWALK_W.y2);
    this.drawZebraV(env, CROSSWALK_E.x1, CROSSWALK_E.x2, CROSSWALK_E.y1, CROSSWALK_E.y2);

    app.stage.addChild(env);

    const shopLabels: Array<{ text: string; x: number; y: number }> = [
      { text: 'SPICE BAZAAR', x: 100, y: 62 },
      { text: 'FABRIC', x: 256, y: 62 },
      { text: 'STREET MARKET', x: 160, y: 184 },
      { text: 'CAFÉ', x: 616, y: 64 },
      { text: 'BOOKS', x: 726, y: 64 },
      { text: 'TECH STORE', x: 88, y: 554 },
      { text: 'BOUTIQUE', x: 232, y: 554 },
      { text: 'SUPERMART', x: 638, y: 556 },
      { text: 'BAKERY', x: 802, y: 556 },
      { text: 'FLOWER MARKET', x: 746, y: 472 },
    ];
    for (const lbl of shopLabels) {
      const t = new Text({
        text: lbl.text,
        style: {
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 13,
          fontWeight: '700',
          fill: 0xf8fafc,
          letterSpacing: 1.2,
          dropShadow: {
            color: 0x000000,
            alpha: 0.7,
            blur: 2,
            distance: 1,
          },
        },
      });
      t.anchor.set(0.5);
      t.position.set(lbl.x, lbl.y);
      app.stage.addChild(t);
    }
  }

  private drawZebraH(g: Graphics, x1: number, x2: number, y1: number, y2: number): void {
    const h = y2 - y1;
    for (let x = x1 + 4; x < x2 - 8; x += 18) {
      g.rect(x, y1, 10, h);
      g.fill({ color: 0xe2e8f0, alpha: 0.85 });
    }
  }

  private drawZebraV(g: Graphics, x1: number, x2: number, y1: number, y2: number): void {
    const w = x2 - x1;
    for (let y = y1 + 4; y < y2 - 8; y += 18) {
      g.rect(x1, y, w, 10);
      g.fill({ color: 0xe2e8f0, alpha: 0.85 });
    }
  }

  private spawnCar(forcedDir?: Direction): void {
    if (this.cars.length >= MAX_CARS) return;
    const dirs: Direction[] = ['N', 'S', 'E', 'W'];
    const dir = forcedDir ?? dirs[Math.floor(Math.random() * dirs.length)];

    // Avoid spawning on top of another car near the edge
    const sameLane = this.cars.filter((c) => c.dir === dir);
    for (const c of sameLane) {
      if (
        (dir === 'S' && c.y < 30) ||
        (dir === 'N' && c.y > SCENE_HEIGHT - 30) ||
        (dir === 'E' && c.x < 30) ||
        (dir === 'W' && c.x > SCENE_WIDTH - 30)
      ) {
        return;
      }
    }

    const car = new Car(dir);
    this.cars.push(car);
    this.carLayer.addChild(car.container);
  }

  private spawnPedestrian(): void {
    if (this.peds.length >= MAX_PEDS) return;
    const ped = new Pedestrian();
    this.peds.push(ped);
    this.pedLayer.addChild(ped.container);
  }

  private update(dt: number): void {
    const store = useIntersectionStore.getState();

    // Fixed 1-second accumulator for the state machine (no setInterval drift)
    this.oneSecondAcc += dt;
    while (this.oneSecondAcc >= 1) {
      this.oneSecondAcc -= 1;
      store.tickSecond();
    }

    const state = useIntersectionStore.getState().controller;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Ensure at least one pedestrian arrives when P is pressed
    const pedTrigger = useIntersectionStore.getState().pedestrianSpawnTrigger;
    if (pedTrigger !== this.lastPedTrigger) {
      this.lastPedTrigger = pedTrigger;
      const waitingCount = this.peds.filter((p) => p.state === 'waiting').length;
      if (waitingCount === 0) {
        this.spawnPedestrian();
      }
    }

    // Update traffic & pedestrian signals
    const lamps = getLamps(state);
    const walkActive = canPedestriansCross(state);
    this.signals.update(lamps.ns, lamps.ew, walkActive);

    // Night mode smooth tint
    const isNight = state.mode === Mode.NIGHT;
    const targetNightAlpha = isNight ? 0.42 : 0;
    this.nightAlpha += (targetNightAlpha - this.nightAlpha) * Math.min(1, dt * 4);
    this.nightOverlay.alpha = this.nightAlpha;

    // Emergency mode pulsing border & ambulance
    const isEmergency = state.mode === Mode.EMERGENCY;
    if (isEmergency && !this.wasEmergency) {
      this.ambulance.reset();
    }
    this.wasEmergency = isEmergency;
    this.ambulance.update(dt, isEmergency);

    if (isEmergency) {
      this.emergPulseTime += dt;
      this.emergencyBorder.alpha = reducedMotion
        ? 0.7
        : 0.35 + 0.55 * Math.abs(Math.sin(this.emergPulseTime * 5));
    } else {
      this.emergencyBorder.alpha = 0;
      this.emergPulseTime = 0;
    }

    // Spawn cars & pedestrians periodically
    this.carSpawnTimer -= dt;
    if (this.carSpawnTimer <= 0) {
      this.spawnCar();
      this.carSpawnTimer = 0.85 + Math.random() * 1.1;
    }

    this.pedSpawnTimer -= dt;
    if (this.pedSpawnTimer <= 0) {
      if (this.peds.length < 6) {
        this.spawnPedestrian();
      }
      this.pedSpawnTimer = 2.4 + Math.random() * 2.5;
    }

    // Update cars grouped by lane so queueing is exact
    const dirs: Direction[] = ['N', 'S', 'E', 'W'];
    let carsInJunction = false;

    for (const dir of dirs) {
      const laneCars = this.cars
        .filter((c) => c.dir === dir)
        .sort((a, b) => b.progress - a.progress); // front-most car first

      const proceed = canApproachProceed(dir, state);
      for (let i = 0; i < laneCars.length; i++) {
        const car = laneCars[i];
        const lead = i > 0 ? laneCars[i - 1] : null;
        car.update(dt, proceed, isNight, lead);
        if (car.isInsideIntersection()) {
          carsInJunction = true;
        }
      }
    }

    // Despawn off-screen cars & count carsPassed
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      if (!car.passed && car.progress > (car.dir === 'S' || car.dir === 'E' ? 580 : -320)) {
        car.passed = true;
        store.incrementCarsPassed();
      }
      if (car.isOffScreen()) {
        this.carLayer.removeChild(car.container);
        car.container.destroy({ children: true });
        this.cars.splice(i, 1);
      }
    }

    // Update pedestrians (never cross while cars are inside the junction)
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const ped = this.peds[i];
      ped.update(dt, walkActive, carsInJunction, reducedMotion);
      if (ped.state === 'done') {
        this.pedLayer.removeChild(ped.container);
        ped.container.destroy({ children: true });
        this.peds.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
