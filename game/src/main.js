// VOID CARTOGRAPHER — game state and rules.
// Burn fuel to reach sites, scan them into the discovery log, sell
// samples at Harbor Nine, and let each find argue for the next route:
// far sites pay more, but the return margin is always on screen.

import { VIEW, RUN_RULES, UPGRADES, PALETTE } from "./config.js";
import { generateWorld, nearestPlanet, richestUncharted } from "./world.js";
import { createShip, stepShip, stepParticles, shipSpeed } from "./ship.js";
import { createInput, driveFromInput, takePressed, clearPressed } from "./input.js";
import { drawScene, cameraFor } from "./render.js";
import { sfx, unlockAudio, toggleMute } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shotNumber = params.get("shot");

let state = null;
const input = createInput(canvas);

function compass(dx, dy) {
  const names = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
  const index = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) / 45) % 8;
  return names[index];
}

function pushLog(title, body, color = PALETTE.cyan) {
  state.log.unshift({ title, body, color });
  state.log = state.log.slice(0, 9);
}

function say(message, seconds = 3.2) {
  state.message = message;
  state.messageTimer = seconds;
}

function nearestUncharted(x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const planet of state.world.planets) {
    if (planet.charted) continue;
    const d = Math.hypot(planet.x - x, planet.y - y);
    if (d < bestDistance) {
      bestDistance = d;
      best = planet;
    }
  }
  return best;
}

function refreshHint() {
  const { ship, world } = state;
  const stationDistance = Math.hypot(world.station.x - ship.x, world.station.y - ship.y);
  const near = nearestPlanet(world, ship.x, ship.y);
  if (state.chartedCount >= RUN_RULES.chartGoal) {
    state.hintText = "Chart complete — Harbor Nine is " + Math.round(stationDistance) +
      " away to the " + compass(world.station.x - ship.x, world.station.y - ship.y) + ". Dock [F] to finish.";
    return;
  }
  if (!near.planet.charted && near.surfaceDistance <= scanRange()) {
    state.hintText = near.planet.name + " is in scan range — press E and hold position.";
    return;
  }
  if (stationDistance <= RUN_RULES.dockRange + 60) {
    state.hintText = "Harbor Nine in reach — press F to dock, sell samples and refuel.";
    return;
  }
  if (ship.fuel < 26) {
    state.hintText = "Fuel is thin. Harbor Nine lies " + Math.round(stationDistance) +
      " to the " + compass(world.station.x - ship.x, world.station.y - ship.y) + ".";
    return;
  }
  const rich = richestUncharted(world);
  if (rich) {
    state.hintText = "Richest uncharted: " + rich.name + " " + "◆".repeat(rich.tier) + " to the " +
      compass(rich.x - ship.x, rich.y - ship.y) + " — far sites pay more samples.";
  }
}

function scanRange() {
  return RUN_RULES.scanRange + (state.ship.upgrades.scanner ? 90 : 0);
}

function newRun(seed) {
  const world = generateWorld(seed);
  const ship = createShip(world.station);
  state = {
    world,
    ship,
    particles: [],
    camera: cameraFor(ship),
    cameraLock: null,
    time: 0,
    mode: "playing",
    loseReason: "",
    log: [],
    target: null,
    scan: null,
    chartedCount: 0,
    solLeft: RUN_RULES.solSeconds,
    message: "",
    messageTimer: 0,
    docked: false,
    dockReport: "",
    hintText: "",
    hurtCooldown: 0,
    warnCooldown: 0,
    frozen: false,
  };
  state.target = nearestUncharted(ship.x, ship.y);
  pushLog("Survey begins at Harbor Nine",
    "Chart " + RUN_RULES.chartGoal + " sites this sol. Near worlds pay little; the far rim pays in samples.",
    PALETTE.accent);
  pushLog("First target plotted",
    state.target.name + " (" + state.target.kind + ") — burn, coast, brake. Drift is free.",
    PALETTE.cyan);
  refreshHint();
  say("Chart " + RUN_RULES.chartGoal + " sites, then come home", 4);
}

function completeScan(planet) {
  planet.charted = true;
  planet.scanPulse = 1;
  state.chartedCount += 1;
  state.ship.samples += planet.samples;
  state.ship.credits += planet.credits;
  state.scan = null;
  sfx.discovered();
  pushLog("✦ " + planet.name + " charted (" + state.chartedCount + "/" + RUN_RULES.chartGoal + ")",
    planet.kind + ": " + planet.finding + ". +" + planet.samples + " " + planet.yieldName +
    ", survey bounty ◉" + planet.credits + ".",
    PALETTE.mint);
  for (let i = 0; i < 46; i += 1) {
    const angle = (i / 46) * Math.PI * 2;
    const speed = 60 + (i % 7) * 26;
    state.particles.push({
      x: planet.x, y: planet.y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life: 0.9, maxLife: 0.9, size: 3.2, color: "125, 255, 178",
    });
  }
  if (state.chartedCount >= RUN_RULES.chartGoal) {
    state.target = null;
    say("Chart complete — dock at Harbor Nine to finish", 5);
  } else {
    state.target = nearestUncharted(state.ship.x, state.ship.y);
    say(planet.name + " charted — +" + planet.samples + " samples, ◉" + planet.credits, 4);
  }
  refreshHint();
}

function tryStartScan() {
  const near = nearestPlanet(state.world, state.ship.x, state.ship.y);
  if (!near.planet || near.planet.charted) {
    say("No uncharted site in scan range");
    sfx.denied();
    return;
  }
  if (near.surfaceDistance > scanRange()) {
    say(near.planet.name + " is " + Math.round(near.surfaceDistance) + " away — close to " + scanRange() + " to scan");
    sfx.denied();
    return;
  }
  state.scan = { planet: near.planet, progress: 0, lastTick: 0 };
  state.target = near.planet;
  say("Scanning " + near.planet.name + " — stay in range", 2.4);
}

function dock() {
  const { ship } = state;
  if (state.chartedCount >= RUN_RULES.chartGoal) {
    state.mode = "won";
    sfx.win();
    pushLog("Returned to Harbor Nine", "Eight sites charted in one sol. The Silent Reach has a map now.", PALETTE.mint);
    return;
  }
  state.docked = true;
  ship.vx = 0;
  ship.vy = 0;
  const sold = ship.samples;
  const saleCredits = sold * RUN_RULES.samplePrice;
  ship.credits += saleCredits;
  ship.samples = 0;

  const fuelWanted = Math.ceil(ship.fuelMax - ship.fuel);
  const fuelBought = Math.min(fuelWanted, Math.floor(ship.credits / RUN_RULES.fuelPrice));
  ship.credits -= fuelBought * RUN_RULES.fuelPrice;
  ship.fuel += fuelBought;

  const hullWanted = Math.ceil(ship.hullMax - ship.hull);
  const hullFixed = Math.min(hullWanted, Math.floor(ship.credits / RUN_RULES.repairPrice));
  ship.credits -= hullFixed * RUN_RULES.repairPrice;
  ship.hull += hullFixed;

  state.dockReport = "Sold " + sold + " samples (◉" + saleCredits + ") · fuel +" + fuelBought +
    " · hull +" + hullFixed + "% · credits ◉" + ship.credits;
  pushLog("Docked at Harbor Nine", state.dockReport + ".", PALETTE.cyan);
  sfx.docked();
  refreshHint();
}

function tryUpgrade(upgrade) {
  const { ship } = state;
  if (ship.upgrades[upgrade.id]) {
    say(upgrade.name + " already installed");
    return;
  }
  if (ship.credits < upgrade.cost) {
    say("Need ◉" + upgrade.cost + " for " + upgrade.name + " — sell more samples");
    sfx.denied();
    return;
  }
  ship.credits -= upgrade.cost;
  ship.upgrades[upgrade.id] = true;
  if (upgrade.id === "tank") {
    ship.fuelMax += 35;
    ship.fuel += 35;
  }
  if (upgrade.id === "plating") ship.hull = Math.min(ship.hullMax, ship.hull + 20);
  pushLog("Upgrade installed: " + upgrade.name, upgrade.blurb + ". Credits left ◉" + ship.credits + ".", PALETTE.accent);
  say(upgrade.name + " installed");
  sfx.upgrade();
}

function lose(reason) {
  if (state.mode !== "playing") return;
  state.mode = "lost";
  state.loseReason = reason;
  state.scan = null;
  sfx.lose();
  pushLog("Survey ended", reason + ". Sites charted: " + state.chartedCount + ".", PALETTE.danger);
}

function handleClick() {
  const click = input.pointer.clicked;
  if (!click) return;
  input.pointer.clicked = null;
  unlockAudio();
  const wx = click.x + state.camera.x;
  const wy = click.y + state.camera.y;
  let best = null;
  let bestDistance = 170;
  for (const planet of state.world.planets) {
    const d = Math.hypot(planet.x - wx, planet.y - wy);
    if (d < bestDistance) {
      bestDistance = d;
      best = planet;
    }
  }
  if (best) {
    state.target = best;
    say("Target plotted: " + best.name + " (" + best.kind + ")");
    sfx.target();
    refreshHint();
  }
}

function hazards(dt) {
  const { ship, world } = state;
  state.hurtCooldown = Math.max(0, state.hurtCooldown - dt);
  state.warnCooldown = Math.max(0, state.warnCooldown - dt);
  const platingFactor = ship.upgrades.plating ? 0.5 : 1;

  for (const storm of world.storms) {
    storm.x += Math.cos(storm.driftAngle) * storm.driftSpeed * dt;
    storm.y += Math.sin(storm.driftAngle) * storm.driftSpeed * dt;
    if (storm.x < 300 || storm.x > 4300) storm.driftAngle = Math.PI - storm.driftAngle;
    if (storm.y < 300 || storm.y > 3100) storm.driftAngle = -storm.driftAngle;

    const dx = ship.x - storm.x;
    const dy = ship.y - storm.y;
    const distance = Math.hypot(dx, dy);
    if (distance < storm.radius && !state.docked) {
      // Tangential shove: the storm throws the ship around its eye.
      const swirl = 150 * (1 - distance / storm.radius) + 40;
      ship.vx += (-dy / (distance || 1)) * swirl * dt;
      ship.vy += (dx / (distance || 1)) * swirl * dt;
      ship.hull -= 4.2 * platingFactor * dt;
      ship.hurtFlash = Math.min(1, ship.hurtFlash + dt * 1.6);
      if (state.warnCooldown <= 0) {
        say("Ion storm — hull taking damage, burn clear", 2.2);
        sfx.warning();
        state.warnCooldown = 4;
      }
    }
  }

  for (const rock of world.asteroids) {
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.angle += rock.spin * dt;
    if (state.docked) continue;
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const distance = Math.hypot(dx, dy);
    const touch = rock.radius + 14;
    if (distance < touch && distance > 0) {
      const nx = dx / distance;
      const ny = dy / distance;
      ship.x = rock.x + nx * touch;
      ship.y = rock.y + ny * touch;
      const impact = Math.abs(ship.vx * nx + ship.vy * ny);
      ship.vx = ship.vx - 1.6 * (ship.vx * nx + ship.vy * ny) * nx;
      ship.vy = ship.vy - 1.6 * (ship.vx * nx + ship.vy * ny) * ny;
      ship.vx *= 0.72;
      ship.vy *= 0.72;
      if (impact > 55 && state.hurtCooldown <= 0) {
        const damage = Math.min(16, (impact - 40) / 9) * platingFactor;
        ship.hull -= damage;
        ship.hurtFlash = 1;
        state.hurtCooldown = 0.8;
        say("Asteroid impact — hull -" + Math.ceil(damage) + "%", 2.4);
        sfx.hurt();
      }
    }
  }

  // Planets are solid: skim the atmosphere, do not land on it.
  for (const planet of world.planets) {
    const dx = ship.x - planet.x;
    const dy = ship.y - planet.y;
    const distance = Math.hypot(dx, dy);
    const floor = planet.radius + 20;
    if (distance < floor && distance > 0) {
      ship.x = planet.x + (dx / distance) * floor;
      ship.y = planet.y + (dy / distance) * floor;
      ship.vx *= 0.82;
      ship.vy *= 0.82;
    }
  }
}

function update(dt) {
  if (state.frozen) return;
  state.time += dt;
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  handleClick();

  if (takePressed(input, "m")) {
    say(toggleMute() ? "Sound off" : "Sound on", 1.6);
  }
  if (takePressed(input, "r")) {
    newRun(Math.floor(Math.random() * 1000000000));
    return;
  }

  for (const planet of state.world.planets) {
    planet.scanPulse = Math.max(0, planet.scanPulse - dt * 0.55);
  }
  stepParticles(state.particles, dt);

  if (state.mode !== "playing") {
    clearPressed(input);
    state.camera = state.cameraLock || cameraFor(state.ship);
    return;
  }

  state.solLeft -= dt;
  if (state.solLeft <= 0) {
    lose("THE SOL RAN OUT");
    return;
  }

  const shipScreenX = state.ship.x - state.camera.x;
  const shipScreenY = state.ship.y - state.camera.y;
  const drive = driveFromInput(input, shipScreenX, shipScreenY);
  const wantsMove = drive.x !== 0 || drive.y !== 0;

  if (state.docked) {
    for (const upgrade of UPGRADES) {
      if (takePressed(input, upgrade.key)) tryUpgrade(upgrade);
    }
    if (takePressed(input, "f") || wantsMove) {
      state.docked = false;
      say("Undocked — the reach is waiting", 2.4);
    }
    clearPressed(input);
    hazards(dt);
    state.camera = state.cameraLock || cameraFor(state.ship);
    return;
  }

  if (takePressed(input, "e")) {
    unlockAudio();
    if (state.scan) {
      state.scan = null;
      say("Scan aborted");
    } else {
      tryStartScan();
    }
  }
  if (takePressed(input, "f")) {
    unlockAudio();
    const stationDistance = Math.hypot(state.world.station.x - state.ship.x, state.world.station.y - state.ship.y);
    if (stationDistance <= RUN_RULES.dockRange) dock();
    else {
      say("Harbor Nine is " + Math.round(stationDistance) + " away — dock within " + RUN_RULES.dockRange);
      sfx.denied();
    }
  }
  clearPressed(input);

  stepShip(state.ship, drive, dt, state.particles);
  hazards(dt);

  if (state.scan) {
    const planet = state.scan.planet;
    const surface = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y) - planet.radius;
    if (surface > scanRange() + 50) {
      state.scan = null;
      say("Scan lost — " + planet.name + " slipped out of range");
      sfx.denied();
    } else {
      const rate = dt / (RUN_RULES.scanSeconds * (state.ship.upgrades.scanner ? 0.62 : 1));
      state.scan.progress += rate;
      if (state.scan.progress - state.scan.lastTick > 0.22) {
        state.scan.lastTick = state.scan.progress;
        sfx.scanTick(state.scan.progress);
      }
      if (state.scan.progress >= 1) completeScan(planet);
    }
  }

  if (state.ship.hull <= 0) {
    state.ship.hull = 0;
    lose("THE HULL GAVE WAY");
    return;
  }
  if (state.ship.fuel <= 0 && shipSpeed(state.ship) < 9) {
    const stationDistance = Math.hypot(state.world.station.x - state.ship.x, state.world.station.y - state.ship.y);
    if (stationDistance > RUN_RULES.dockRange) {
      lose("STRANDED IN THE DARK");
      return;
    }
  }

  refreshHint();
  state.camera = state.cameraLock || cameraFor(state.ship);
}

// ---- Deterministic showcase scenes for screenshots (?shot=1..4) ----
// These only preset a believable mid-run state; normal play is untouched.

function presetLog(entries) {
  state.log = entries;
}

function trailParticles(count, color) {
  const ship = state.ship;
  for (let i = 0; i < count; i += 1) {
    const back = 24 + i * 13;
    state.particles.push({
      x: ship.x - Math.cos(ship.angle) * back + Math.sin(i * 2.3) * 7,
      y: ship.y - Math.sin(ship.angle) * back + Math.cos(i * 1.7) * 7,
      vx: 0, vy: 0,
      life: 0.85 - i * 0.05, maxLife: 0.85,
      size: 5.5 - i * 0.32, color,
    });
  }
}

function chartQuietly(planet) {
  planet.charted = true;
  state.chartedCount += 1;
}

function setupShot(number) {
  newRun(20261204);
  state.frozen = true;
  state.time = 12.5;
  const { world, ship } = state;
  const planets = world.planets;

  if (number === "1") {
    // Cover: mid-scan beside a banded world, log and resources full.
    chartQuietly(planets[0]);
    chartQuietly(planets[1]);
    chartQuietly(planets[5]);
    const focus = planets[2];
    ship.x = focus.x - 315;
    ship.y = focus.y + 165;
    ship.vx = 118;
    ship.vy = -64;
    ship.angle = Math.atan2(focus.y - ship.y, focus.x - ship.x);
    ship.flame = 1;
    ship.thrusting = true;
    ship.fuel = 68;
    ship.hull = 86;
    ship.credits = 342;
    ship.samples = 7;
    state.solLeft = 504;
    state.target = planets[4];
    state.scan = { planet: focus, progress: 0.62, lastTick: 0.62 };
    presetLog([
      { title: "✦ " + planets[5].name + " charted (3/8)", body: planets[5].kind + ": " + planets[5].finding + ". +" + planets[5].samples + " " + planets[5].yieldName + ", bounty ◉" + planets[5].credits + ".", color: PALETTE.mint },
      { title: "✦ " + planets[1].name + " charted (2/8)", body: planets[1].kind + ": " + planets[1].finding + ". +" + planets[1].samples + " " + planets[1].yieldName + ".", color: PALETTE.mint },
      { title: "✦ " + planets[0].name + " charted (1/8)", body: planets[0].kind + ": " + planets[0].finding + ".", color: PALETTE.mint },
      { title: "Survey begins at Harbor Nine", body: "Near worlds pay little; the far rim pays in samples.", color: PALETTE.accent },
    ]);
    say("Scanning " + focus.name + " — stay in range", 9);
    state.cameraLock = { x: focus.x - 655, y: focus.y - 345 };
    trailParticles(13, "255, 190, 90");
  } else if (number === "2") {
    // Docked: samples sold, upgrades on offer, station alongside.
    for (const index of [0, 1, 2, 5, 6]) chartQuietly(planets[index]);
    ship.x = world.station.x + 128;
    ship.y = world.station.y + 96;
    ship.angle = -2.25;
    ship.fuel = 100;
    ship.hull = 100;
    ship.credits = 486;
    ship.samples = 0;
    ship.upgrades.scanner = true;
    state.solLeft = 392;
    state.docked = true;
    state.dockReport = "Sold 11 samples (◉286) · fuel +41 · hull +14% · credits ◉486";
    state.target = planets[4];
    state.cameraLock = { x: world.station.x - 758, y: world.station.y - 400 };
    presetLog([
      { title: "Docked at Harbor Nine", body: "Sold 11 samples (◉286), refuelled and repaired. Far rim next.", color: PALETTE.cyan },
      { title: "✦ " + planets[6].name + " charted (5/8)", body: planets[6].kind + ": " + planets[6].finding + ".", color: PALETTE.mint },
      { title: "✦ " + planets[2].name + " charted (4/8)", body: planets[2].kind + ": " + planets[2].finding + ".", color: PALETTE.mint },
      { title: "Upgrade installed: DEEP SCANNER", body: "+90 scan range, faster scans.", color: PALETTE.accent },
    ]);
    say("", 0);
    state.message = "";
  } else if (number === "3") {
    // Far rim: a ◆◆◆◆ world, an ion storm and a thin fuel gauge.
    for (const index of [0, 1, 2, 3, 5, 6]) chartQuietly(planets[index]);
    const focus = planets[4];
    ship.x = focus.x - 360;
    ship.y = focus.y + 210;
    ship.vx = 150;
    ship.vy = -88;
    ship.angle = Math.atan2(focus.y - ship.y, focus.x - ship.x);
    ship.flame = 1;
    ship.thrusting = true;
    ship.boosting = true;
    ship.fuel = 23;
    ship.hull = 64;
    ship.credits = 518;
    ship.samples = 13;
    state.solLeft = 271;
    state.target = focus;
    world.storms[0].x = focus.x - 430;
    world.storms[0].y = focus.y + 90;
    world.storms[0].radius = 205;
    state.cameraLock = { x: focus.x - 665, y: focus.y - 330 };
    presetLog([
      { title: "✦ " + planets[3].name + " charted (6/8)", body: planets[3].kind + ": " + planets[3].finding + ". +" + planets[3].samples + " " + planets[3].yieldName + ".", color: PALETTE.mint },
      { title: "Ion storm brushed the hull", body: "Storm plating would halve this. The far rim is not gentle.", color: PALETTE.violet },
      { title: "✦ " + planets[6].name + " charted (5/8)", body: planets[6].kind + ": " + planets[6].finding + ".", color: PALETTE.mint },
      { title: "Docked at Harbor Nine", body: "Sold 11 samples, refuelled, bought the deep scanner.", color: PALETTE.cyan },
    ]);
    say("⚠ LOW FUEL — chart " + focus.name + ", then run for home", 9);
    trailParticles(15, "125, 240, 255");
  } else {
    // Discovery lands: eighth site charted, burst of light, run home.
    for (const index of [0, 1, 2, 3, 5, 6, 7]) chartQuietly(planets[index]);
    const focus = planets[4];
    chartQuietly(focus);
    focus.scanPulse = 0.82;
    ship.x = focus.x - 300;
    ship.y = focus.y + 150;
    ship.vx = -70;
    ship.vy = 42;
    ship.angle = Math.atan2(ship.vy, ship.vx);
    ship.flame = 0.85;
    ship.thrusting = true;
    ship.fuel = 31;
    ship.hull = 72;
    ship.credits = 764;
    ship.samples = 18;
    state.solLeft = 198;
    state.target = null;
    presetLog([
      { title: "✦ " + focus.name + " charted (8/8)", body: focus.kind + ": " + focus.finding + ". +" + focus.samples + " " + focus.yieldName + ", bounty ◉" + focus.credits + ". Chart complete.", color: PALETTE.mint },
      { title: "✦ " + planets[7].name + " charted (7/8)", body: planets[7].kind + ": " + planets[7].finding + ".", color: PALETTE.mint },
      { title: "✦ " + planets[3].name + " charted (6/8)", body: planets[3].kind + ": " + planets[3].finding + ".", color: PALETTE.mint },
      { title: "Ion storm brushed the hull", body: "Burned clear with 64% hull and a story.", color: PALETTE.violet },
    ]);
    say("Chart complete — dock at Harbor Nine to finish", 9);
    state.cameraLock = { x: focus.x - 655, y: focus.y - 345 };
    for (let i = 0; i < 40; i += 1) {
      const angle = (i / 40) * Math.PI * 2;
      const distance = 70 + (i % 6) * 26;
      state.particles.push({
        x: focus.x + Math.cos(angle) * distance,
        y: focus.y + Math.sin(angle) * distance,
        vx: 0, vy: 0, life: 0.8, maxLife: 0.9, size: 3.4, color: "125, 255, 178",
      });
    }
    trailParticles(11, "255, 190, 90");
  }

  refreshHint();
  if (!state.cameraLock) state.camera = cameraFor(ship);
  else state.camera = state.cameraLock;
}

if (shotNumber) setupShot(shotNumber);
else newRun(Math.floor(Math.random() * 1000000000));

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  update(dt);
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
