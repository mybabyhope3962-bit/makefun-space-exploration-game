// The survey ship: thrust, inertia and drift.
// Velocity is never set directly by input — the drive only pushes,
// so every route is a burn, a coast and a braking decision.

import { SHIP_TUNING, WORLD } from "./config.js";

export function createShip(station) {
  return {
    x: station.x + 150,
    y: station.y - 40,
    vx: 0,
    vy: 0,
    angle: -0.5,
    fuel: SHIP_TUNING.fuelMax,
    fuelMax: SHIP_TUNING.fuelMax,
    hull: 100,
    hullMax: 100,
    credits: 120,
    samples: 0,
    thrusting: false,
    boosting: false,
    braking: false,
    thrustX: 0,
    thrustY: 0,
    flame: 0,
    hurtFlash: 0,
    upgrades: { tank: false, scanner: false, plating: false },
  };
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

// One physics step. `drive` is a unit-ish vector from input,
// `pointerDrive` optionally overrides it while the mouse is held.
export function stepShip(ship, drive, dt, particles) {
  const boosting = drive.boost && ship.fuel > 0;
  const braking = drive.brake && ship.fuel > 0;
  const wantsThrust = (drive.x !== 0 || drive.y !== 0) && ship.fuel > 0;

  ship.thrusting = wantsThrust;
  ship.boosting = boosting && wantsThrust;
  ship.braking = braking;

  if (wantsThrust) {
    const length = Math.hypot(drive.x, drive.y) || 1;
    const ux = drive.x / length;
    const uy = drive.y / length;
    const power = boosting ? SHIP_TUNING.boostThrust : SHIP_TUNING.thrust;
    ship.vx += ux * power * dt;
    ship.vy += uy * power * dt;
    ship.thrustX = ux;
    ship.thrustY = uy;
    ship.fuel = Math.max(0, ship.fuel - (boosting ? SHIP_TUNING.boostFuelPerSecond : SHIP_TUNING.fuelPerSecond) * dt);
    ship.flame = Math.min(1, ship.flame + dt * 6);
    spawnExhaust(ship, particles, boosting);
  } else {
    ship.flame = Math.max(0, ship.flame - dt * 5);
  }

  if (braking) {
    const damp = Math.exp(-SHIP_TUNING.brakeDrag * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    ship.fuel = Math.max(0, ship.fuel - SHIP_TUNING.brakeFuelPerSecond * dt);
    spawnBrakePuffs(ship, particles);
  }

  const coast = Math.exp(-SHIP_TUNING.spaceDrag * dt);
  ship.vx *= coast;
  ship.vy *= coast;

  const speed = shipSpeed(ship);
  if (speed > SHIP_TUNING.maxSpeed) {
    const scale = SHIP_TUNING.maxSpeed / speed;
    ship.vx *= scale;
    ship.vy *= scale;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The reach has an edge: soft walls that bleed speed instead of bouncing.
  const m = WORLD.margin * 0.45;
  if (ship.x < m) { ship.x = m; ship.vx = Math.max(0, ship.vx * 0.4); }
  if (ship.y < m) { ship.y = m; ship.vy = Math.max(0, ship.vy * 0.4); }
  if (ship.x > WORLD.width - m) { ship.x = WORLD.width - m; ship.vx = Math.min(0, ship.vx * 0.4); }
  if (ship.y > WORLD.height - m) { ship.y = WORLD.height - m; ship.vy = Math.min(0, ship.vy * 0.4); }

  // Nose follows the burn first, then the drift, so heading reads honestly.
  const facing = wantsThrust
    ? Math.atan2(ship.thrustY, ship.thrustX)
    : speed > 24 ? Math.atan2(ship.vy, ship.vx) : ship.angle;
  let turn = facing - ship.angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  ship.angle += turn * Math.min(1, dt * 7);

  ship.hurtFlash = Math.max(0, ship.hurtFlash - dt * 2.4);
}

function spawnExhaust(ship, particles, boosting) {
  const backX = ship.x - Math.cos(ship.angle) * 20;
  const backY = ship.y - Math.sin(ship.angle) * 20;
  const count = boosting ? 5 : 3;
  for (let i = 0; i < count; i += 1) {
    const spread = (Math.random() - 0.5) * 0.55;
    const angle = ship.angle + Math.PI + spread;
    const speed = 130 + Math.random() * 150 + (boosting ? 110 : 0);
    particles.push({
      x: backX, y: backY,
      vx: Math.cos(angle) * speed + ship.vx * 0.35,
      vy: Math.sin(angle) * speed + ship.vy * 0.35,
      life: 0.45 + Math.random() * 0.4,
      maxLife: 0.85,
      size: 2.4 + Math.random() * 3.4,
      color: boosting ? "125, 240, 255" : "255, 190, 90",
    });
  }
}

function spawnBrakePuffs(ship, particles) {
  for (let i = 0; i < 2; i += 1) {
    const side = i === 0 ? 1 : -1;
    const angle = ship.angle + side * 1.9;
    particles.push({
      x: ship.x + Math.cos(ship.angle) * 14,
      y: ship.y + Math.sin(ship.angle) * 14,
      vx: Math.cos(angle) * 90 + ship.vx * 0.3,
      vy: Math.sin(angle) * 90 + ship.vy * 0.3,
      life: 0.35, maxLife: 0.35, size: 2.6, color: "180, 225, 255",
    });
  }
}

export function stepParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-1.6 * dt);
    p.vy *= Math.exp(-1.6 * dt);
  }
}

// Rough fuel to cover a distance with one burn and one braking burn.
// Shown in the target panel so a route is a number, not a guess.
export function fuelEstimate(distance) {
  return Math.max(1, Math.round(distance / 95));
}
