// All drawing: the star map, planets, the ship and its drift,
// plus the HUD — resources, discovery log, chart and target readout.
// Everything is canvas shapes and text; the game ships no images.

import { VIEW, WORLD, PALETTE, RUN_RULES, UPGRADES } from "./config.js";
import { fuelEstimate, shipSpeed } from "./ship.js";

const FONT = "'Segoe UI', system-ui, sans-serif";

function font(weight, size) {
  return weight + " " + size + "px " + FONT;
}

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function label(ctx, text, x, y, size, color, weight = 700, align = "left") {
  ctx.font = font(weight, size);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillText(text, x + 1.5, y + 1.5);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Tiny seeded generator for crater and rock shapes, stable per object.
function shapeRng(seed) {
  let s = (seed >>> 0) || 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function cameraFor(ship) {
  const x = Math.max(0, Math.min(WORLD.width - VIEW.width, ship.x - 500));
  const y = Math.max(0, Math.min(WORLD.height - VIEW.height, ship.y - VIEW.height / 2));
  return { x, y };
}

function drawBackdrop(ctx, state) {
  const { camera, world, time } = state;
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, "#081226");
  gradient.addColorStop(0.55, PALETTE.void);
  gradient.addColorStop(1, PALETTE.voidDeep);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  for (const nebula of world.nebulae) {
    const x = nebula.x - camera.x * 0.55;
    const y = nebula.y - camera.y * 0.55;
    if (x < -nebula.radius || y < -nebula.radius || x > VIEW.width + nebula.radius || y > VIEW.height + nebula.radius) continue;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, nebula.radius);
    glow.addColorStop(0, nebula.color + nebula.alpha + ")");
    glow.addColorStop(1, nebula.color + "0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, nebula.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const parallax = [0.35, 0.6, 0.88];
  for (const star of world.stars) {
    const p = parallax[star.layer];
    let x = (star.x - camera.x * p) % VIEW.width;
    let y = (star.y - camera.y * p) % VIEW.height;
    if (x < 0) x += VIEW.width;
    if (y < 0) y += VIEW.height;
    const twinkle = 0.55 + 0.45 * Math.sin(time * 1.7 + star.twinkle);
    ctx.globalAlpha = (0.35 + star.layer * 0.28) * twinkle;
    ctx.fillStyle = star.layer === 2 ? "#ffffff" : "#bcd9ff";
    ctx.beginPath();
    ctx.arc(x, y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Faint survey grid so motion and drift are visible against space.
  ctx.strokeStyle = "rgba(90, 150, 220, 0.10)";
  ctx.lineWidth = 1;
  const grid = 200;
  const startX = -(camera.x % grid);
  const startY = -(camera.y % grid);
  ctx.beginPath();
  for (let x = startX; x < VIEW.width; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, VIEW.height); }
  for (let y = startY; y < VIEW.height; y += grid) { ctx.moveTo(0, y); ctx.lineTo(VIEW.width, y); }
  ctx.stroke();
}

function drawStorm(ctx, storm, sx, sy, time) {
  const pulse = 1 + Math.sin(time * 1.3 + storm.seed) * 0.04;
  const radius = storm.radius * pulse;
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
  glow.addColorStop(0, "rgba(177, 140, 255, 0.30)");
  glow.addColorStop(0.7, "rgba(120, 80, 230, 0.16)");
  glow.addColorStop(1, "rgba(120, 80, 230, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(sx, sy);
  for (let arm = 0; arm < 3; arm += 1) {
    ctx.beginPath();
    for (let step = 0; step <= 26; step += 1) {
      const t = step / 26;
      const angle = storm.seed + arm * 2.1 + time * 0.35 + t * 3.4;
      const r = 14 + t * (radius - 24);
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r * 0.82;
      if (step === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "rgba(205, 180, 255, 0.5)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
  label(ctx, "ION STORM", sx, sy - radius - 14, 15, PALETTE.violet, 800, "center");
}

function drawPlanet(ctx, planet, sx, sy, time, isTarget) {
  const r = planet.radius;

  const halo = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 2.1);
  halo.addColorStop(0, planet.colors[1] + "44");
  halo.addColorStop(1, planet.colors[1] + "00");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  if (planet.ring) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.32);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.85, r * 0.46, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(230, 220, 255, 0.55)";
    ctx.lineWidth = r * 0.16;
    ctx.stroke();
    ctx.restore();
  }

  const body = ctx.createRadialGradient(sx - r * 0.45, sy - r * 0.5, r * 0.15, sx, sy, r * 1.12);
  body.addColorStop(0, planet.colors[2]);
  body.addColorStop(0.45, planet.colors[1]);
  body.addColorStop(1, planet.colors[0]);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.clip();
  // Latitude bands drifting with the planet's own seed.
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = planet.band;
  for (let i = 0; i < 4; i += 1) {
    const bandY = sy - r + ((i + 0.5 + Math.sin(planet.bandSeed + i) * 0.22) / 4) * r * 2;
    ctx.beginPath();
    ctx.ellipse(sx, bandY, r * 1.05, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = "#ffffff";
  const rng = shapeRng(planet.craterSeed);
  for (let i = 0; i < 7; i += 1) {
    const cx = sx + (rng() - 0.5) * r * 1.5;
    const cy = sy + (rng() - 0.5) * r * 1.5;
    const cr = 3 + rng() * r * 0.16;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Night side.
  const shade = ctx.createLinearGradient(sx - r, sy, sx + r, sy);
  shade.addColorStop(0.55, "rgba(0,0,20,0)");
  shade.addColorStop(1, "rgba(0,0,25,0.62)");
  ctx.fillStyle = shade;
  ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (planet.ring) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.32);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.85, r * 0.46, 0, 0.15, Math.PI - 0.15);
    ctx.strokeStyle = "rgba(245, 238, 255, 0.8)";
    ctx.lineWidth = r * 0.13;
    ctx.stroke();
    ctx.restore();
  }

  if (planet.scanPulse > 0) {
    ctx.beginPath();
    ctx.arc(sx, sy, r + (1 - planet.scanPulse) * 130, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(125, 255, 178," + (planet.scanPulse * 0.8) + ")";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  if (isTarget) {
    const c = r + 26 + Math.sin(time * 4) * 4;
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 3.5;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(sx + dx * c, sy + dy * c - dy * 20);
      ctx.lineTo(sx + dx * c, sy + dy * c);
      ctx.lineTo(sx + dx * c - dx * 20, sy + dy * c);
      ctx.stroke();
    }
  }

  const stars = "◆".repeat(planet.tier);
  label(ctx, planet.name.toUpperCase(), sx, sy + r + 26, 21, "#ffffff", 800, "center");
  if (planet.charted) {
    label(ctx, "✓ CHARTED · " + planet.kind, sx, sy + r + 50, 15, PALETTE.mint, 700, "center");
  } else {
    label(ctx, stars + " " + planet.kind + " · +" + planet.samples + " samples", sx, sy + r + 50, 15, PALETTE.accent, 700, "center");
  }
}

function drawStation(ctx, station, sx, sy, time) {
  const beacon = 0.5 + 0.5 * Math.sin(time * 3);
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 150);
  glow.addColorStop(0, "rgba(87, 230, 255, 0.28)");
  glow.addColorStop(1, "rgba(87, 230, 255, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, 150, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(sx, sy);
  // Docking ring, slowly turning.
  ctx.save();
  ctx.rotate(time * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.strokeStyle = "#9fd8f2";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.fillStyle = PALETTE.accent;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 52, Math.sin(a) * 52, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Solar wings and hub.
  ctx.fillStyle = "#2b6cb8";
  ctx.fillRect(-118, -13, 58, 26);
  ctx.fillRect(60, -13, 58, 26);
  ctx.strokeStyle = "rgba(180, 225, 255, 0.8)";
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 4; i += 1) {
    ctx.beginPath(); ctx.moveTo(-118 + i * 14.5, -13); ctx.lineTo(-118 + i * 14.5, 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(60 + i * 14.5, -13); ctx.lineTo(60 + i * 14.5, 13); ctx.stroke();
  }
  ctx.fillStyle = "#d7e9f5";
  ctx.fillRect(-62, -6, 124, 12);
  const hub = ctx.createRadialGradient(-8, -10, 4, 0, 0, 34);
  hub.addColorStop(0, "#ffffff");
  hub.addColorStop(1, "#7fa8c4");
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#123a5c";
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 107, 122," + (0.35 + beacon * 0.65) + ")";
  ctx.beginPath();
  ctx.arc(0, -38, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  label(ctx, "HARBOR NINE STATION", sx, sy + 86, 20, PALETTE.cyan, 800, "center");
  label(ctx, "fuel · repairs · sell samples — dock [F]", sx, sy + 110, 15, PALETTE.dim, 600, "center");
}

function drawAsteroid(ctx, rock, sx, sy) {
  const rng = shapeRng(rock.seed);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(rock.angle);
  ctx.beginPath();
  const points = 8;
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2;
    const r = rock.radius * (0.72 + rng() * 0.45);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const fill = ctx.createRadialGradient(-rock.radius * 0.3, -rock.radius * 0.3, 2, 0, 0, rock.radius * 1.2);
  fill.addColorStop(0, "#a89a86");
  fill.addColorStop(1, "#4c4438");
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "rgba(230, 220, 200, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawShip(ctx, state, sx, sy) {
  const { ship, time } = state;

  // Drift predictor: where inertia alone will carry the ship.
  const speed = shipSpeed(ship);
  if (speed > 30) {
    ctx.save();
    ctx.setLineDash([4, 9]);
    ctx.strokeStyle = "rgba(160, 220, 255, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + ship.vx * 0.85, sy + ship.vy * 0.85);
    ctx.stroke();
    ctx.restore();
    label(ctx, Math.round(speed) + " m/s drift", sx + ship.vx * 0.85, sy + ship.vy * 0.85 - 16, 14, PALETTE.dim, 700, "center");
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);

  if (ship.flame > 0.03) {
    const flicker = 0.85 + Math.sin(time * 42) * 0.18 + Math.random() * 0.08;
    const length = (ship.boosting ? 62 : 42) * ship.flame * flicker;
    const flame = ctx.createLinearGradient(-16, 0, -16 - length, 0);
    flame.addColorStop(0, "rgba(255,255,255,0.95)");
    flame.addColorStop(0.3, ship.boosting ? "rgba(125,240,255,0.9)" : "rgba(255,190,90,0.9)");
    flame.addColorStop(1, "rgba(255,110,60,0)");
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-15, -7);
    ctx.lineTo(-16 - length, 0);
    ctx.lineTo(-15, 7);
    ctx.closePath();
    ctx.fill();
  }

  // Hull: a long survey dart with swept wings and a gold spine.
  const hull = ctx.createLinearGradient(0, -16, 0, 16);
  hull.addColorStop(0, "#f4fbff");
  hull.addColorStop(0.5, "#b9d4e8");
  hull.addColorStop(1, "#5f84a6");
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(8, -8);
  ctx.lineTo(-6, -24);
  ctx.lineTo(-17, -22);
  ctx.lineTo(-13, -7);
  ctx.lineTo(-18, 0);
  ctx.lineTo(-13, 7);
  ctx.lineTo(-17, 22);
  ctx.lineTo(-6, 24);
  ctx.lineTo(8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(10, 30, 50, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.lineTo(2, -3.4);
  ctx.lineTo(-14, -3.4);
  ctx.lineTo(-14, 3.4);
  ctx.lineTo(2, 3.4);
  ctx.closePath();
  ctx.fill();

  const canopy = ctx.createRadialGradient(12, -3, 1, 12, 0, 9);
  canopy.addColorStop(0, "#d8fbff");
  canopy.addColorStop(1, "#1668a8");
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.ellipse(12, 0, 9, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = ship.boosting ? "#bdf6ff" : "#ffd9a0";
  ctx.beginPath();
  ctx.arc(-16, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();

  if (ship.hurtFlash > 0) {
    ctx.globalAlpha = ship.hurtFlash * 0.65;
    ctx.fillStyle = PALETTE.danger;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  label(ctx, "SS CARTOGRAPHER", sx, sy - 44, 14, "#ffffff", 800, "center");
}

function drawParticles(ctx, state) {
  const { particles, camera } = state;
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = "rgba(" + p.color + "," + (alpha * 0.85) + ")";
    ctx.beginPath();
    ctx.arc(p.x - camera.x, p.y - camera.y, p.size * (0.5 + alpha * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawScan(ctx, state, shipX, shipY) {
  const scan = state.scan;
  if (!scan) return;
  const planet = scan.planet;
  const px = planet.x - state.camera.x;
  const py = planet.y - state.camera.y;

  ctx.save();
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = "rgba(87, 230, 255, 0.75)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(shipX, shipY);
  ctx.lineTo(px, py);
  ctx.stroke();
  ctx.restore();

  for (let ring = 0; ring < 3; ring += 1) {
    const phase = (state.time * 0.9 + ring / 3) % 1;
    ctx.beginPath();
    ctx.arc(px, py, planet.radius + 12 + phase * 90, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(87, 230, 255," + (0.75 * (1 - phase)) + ")";
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(px, py, planet.radius + 18, -Math.PI / 2, -Math.PI / 2 + scan.progress * Math.PI * 2);
  ctx.strokeStyle = PALETTE.mint;
  ctx.lineWidth = 7;
  ctx.stroke();

  label(ctx, "SCANNING " + planet.name.toUpperCase() + "  " + Math.round(scan.progress * 100) + "%",
    px, py - planet.radius - 42, 24, PALETTE.cyan, 800, "center");
}

function drawTargetLine(ctx, state, shipX, shipY) {
  const target = state.target;
  if (!target || target.charted) return;
  const tx = target.x - state.camera.x;
  const ty = target.y - state.camera.y;
  ctx.save();
  ctx.setLineDash([3, 11]);
  ctx.strokeStyle = "rgba(255, 209, 102, 0.65)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(shipX, shipY);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.restore();
}

function edgeMarker(ctx, state, wx, wy, text, color) {
  const sx = wx - state.camera.x;
  const sy = wy - state.camera.y;
  if (sx > 30 && sx < VIEW.width - 330 && sy > 90 && sy < VIEW.height - 30) return;
  const cx = Math.max(98, Math.min(VIEW.width - 408, sx));
  let cy = Math.max(116, Math.min(VIEW.height - 140, sy));
  // Keep the marker clear of the target panel in the bottom-left.
  if (cx < 460 && cy > 505) cy = 505;
  const angle = Math.atan2(sy - cy, sx - cx);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-8, -9);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const distance = Math.round(Math.hypot(wx - state.ship.x, wy - state.ship.y));
  label(ctx, text + " " + distance, cx, cy + 26, 14, color, 800, "center");
}

function resourceBar(ctx, x, y, w, fraction, color) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, 14, 7);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fill();
  const filled = Math.max(0, Math.min(1, fraction)) * w;
  if (filled > 4) {
    ctx.beginPath();
    ctx.roundRect(x, y, filled, 14, 7);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 14, 7);
  ctx.stroke();
}

function formatSol(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return mins + ":" + String(secs).padStart(2, "0");
}

function drawTopBar(ctx, state) {
  const { ship } = state;
  panel(ctx, 12, 10, VIEW.width - 24, 62, 14);
  label(ctx, "VOID CARTOGRAPHER", 30, 32, 25, "#ffffff", 900);
  label(ctx, "chart the Silent Reach", 31, 56, 14, PALETTE.dim, 600);

  const fuelFraction = ship.fuel / ship.fuelMax;
  label(ctx, "FUEL", 330, 28, 15, PALETTE.dim, 800);
  resourceBar(ctx, 330, 40, 150, fuelFraction, fuelFraction < 0.25 ? PALETTE.danger : PALETTE.accent);
  label(ctx, Math.ceil(ship.fuel) + " / " + ship.fuelMax, 490, 47, 19, fuelFraction < 0.25 ? PALETTE.danger : "#ffffff", 800);

  label(ctx, "HULL", 585, 28, 15, PALETTE.dim, 800);
  resourceBar(ctx, 585, 40, 120, ship.hull / ship.hullMax, ship.hull < 35 ? PALETTE.danger : PALETTE.mint);
  label(ctx, Math.ceil(ship.hull) + "%", 715, 47, 19, "#ffffff", 800);

  label(ctx, "CREDITS", 782, 28, 15, PALETTE.dim, 800);
  label(ctx, "◉ " + ship.credits, 782, 52, 22, PALETTE.accent, 900);

  label(ctx, "SAMPLES", 905, 28, 15, PALETTE.dim, 800);
  label(ctx, "⬢ " + ship.samples, 905, 52, 22, PALETTE.cyan, 900);

  label(ctx, "CHARTED", 1012, 28, 15, PALETTE.dim, 800);
  label(ctx, state.chartedCount + " / " + RUN_RULES.chartGoal, 1012, 52, 22, PALETTE.mint, 900);

  label(ctx, "SOL LEFT", 1118, 28, 15, PALETTE.dim, 800);
  label(ctx, formatSol(state.solLeft), 1118, 52, 22, state.solLeft < 90 ? PALETTE.danger : "#ffffff", 900);
}

function drawObjective(ctx, state) {
  panel(ctx, 12, 82, 520, 58, 12);
  const goalMet = state.chartedCount >= RUN_RULES.chartGoal;
  label(ctx, goalMet ? "OBJECTIVE: return and dock at Harbor Nine" :
    "OBJECTIVE: chart " + RUN_RULES.chartGoal + " sites, then dock at Harbor Nine",
    28, 103, 18, "#ffffff", 800);
  label(ctx, state.hintText, 28, 126, 15, PALETTE.accent, 600);
}

function drawLog(ctx, state) {
  const x = 952;
  const y = 82;
  const w = 316;
  const h = 402;
  panel(ctx, x, y, w, h, 14);
  label(ctx, "DISCOVERY LOG", x + 18, y + 28, 21, PALETTE.cyan, 900);
  label(ctx, state.chartedCount + " charted", x + w - 18, y + 28, 15, PALETTE.dim, 700, "right");
  ctx.strokeStyle = "rgba(110, 200, 255, 0.35)";
  ctx.beginPath();
  ctx.moveTo(x + 16, y + 48);
  ctx.lineTo(x + w - 16, y + 48);
  ctx.stroke();

  let cursor = y + 74;
  for (const entry of state.log.slice(0, 6)) {
    label(ctx, entry.title, x + 18, cursor, 17, entry.color, 800);
    cursor += 20;
    ctx.font = font(500, 14.5);
    for (const line of wrapText(ctx, entry.body, w - 36).slice(0, 3)) {
      label(ctx, line, x + 18, cursor, 14.5, PALETTE.dim, 500);
      cursor += 18;
    }
    cursor += 7;
    if (cursor > y + h - 30) break;
  }
}

function drawMinimap(ctx, state) {
  const x = 952;
  const y = 496;
  const w = 316;
  const h = 292;
  panel(ctx, x, y, w, h, 14);
  label(ctx, "CHART OF THE SILENT REACH", x + 18, y + 26, 17, PALETTE.cyan, 900);
  const mapX = x + 16;
  const mapY = y + 46;
  const mapW = w - 32;
  const mapH = h - 66;
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 8);
  ctx.fillStyle = "rgba(4, 10, 24, 0.9)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110, 200, 255, 0.3)";
  ctx.stroke();

  const toMap = (wx, wy) => [mapX + (wx / WORLD.width) * mapW, mapY + (wy / WORLD.height) * mapH];

  for (const storm of state.world.storms) {
    const [sx, sy] = toMap(storm.x, storm.y);
    ctx.fillStyle = "rgba(177, 140, 255, 0.35)";
    ctx.beginPath();
    ctx.arc(sx, sy, (storm.radius / WORLD.width) * mapW, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const planet of state.world.planets) {
    const [px, py] = toMap(planet.x, planet.y);
    ctx.fillStyle = planet.charted ? PALETTE.mint : PALETTE.accent;
    ctx.beginPath();
    ctx.arc(px, py, 3 + planet.tier * 1.4, 0, Math.PI * 2);
    ctx.fill();
    if (state.target && planet.id === state.target.id && !planet.charted) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 9 + planet.tier, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const [stX, stY] = toMap(state.world.station.x, state.world.station.y);
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillRect(stX - 5, stY - 5, 10, 10);
  label(ctx, "HARBOR NINE", stX + 10, stY, 11, PALETTE.cyan, 800);

  const [vx, vy] = toMap(state.camera.x, state.camera.y);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(vx, vy, (VIEW.width / WORLD.width) * mapW, (VIEW.height / WORLD.height) * mapH);

  const [shipX, shipY] = toMap(state.ship.x, state.ship.y);
  ctx.save();
  ctx.translate(shipX, shipY);
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -5.5);
  ctx.lineTo(-6, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  label(ctx, "◆ far sites pay more · violet = ion storm", x + 18, y + h - 14, 13, PALETTE.faint, 600);
}

function drawTargetPanel(ctx, state) {
  const target = state.target;
  if (!target) return;
  const x = 12;
  const y = 556;
  const w = 430;
  const h = 128;
  panel(ctx, x, y, w, h, 14);
  const distance = Math.round(Math.hypot(target.x - state.ship.x, target.y - state.ship.y));
  const homeDistance = Math.round(Math.hypot(state.world.station.x - target.x, state.world.station.y - target.y));
  const need = fuelEstimate(distance);
  const homeNeed = fuelEstimate(homeDistance);
  const margin = Math.floor(state.ship.fuel) - need - homeNeed;

  label(ctx, "TARGET  " + target.name.toUpperCase(), x + 18, y + 28, 21, PALETTE.accent, 900);
  label(ctx, target.kind + " · " + "◆".repeat(target.tier) + " · +" + target.samples + " samples · ◉" + target.credits,
    x + 18, y + 54, 16, "#ffffff", 600);
  label(ctx, "distance " + distance + " · burn ≈" + need + " fuel · home from there ≈" + homeNeed,
    x + 18, y + 80, 16, PALETTE.dim, 600);
  const verdict = target.charted ? "already charted — pick a new site" :
    margin >= 18 ? "RETURN MARGIN: comfortable (" + margin + " spare)" :
    margin >= 0 ? "RETURN MARGIN: tight (" + margin + " spare) — no detours" :
    "RETURN MARGIN: NOT ENOUGH — refuel first";
  label(ctx, verdict, x + 18, y + 106, 16.5,
    target.charted ? PALETTE.mint : margin >= 18 ? PALETTE.mint : margin >= 0 ? PALETTE.accent : PALETTE.danger, 800);
}

function drawControls(ctx) {
  panel(ctx, 12, 694, 926, 94, 14);
  label(ctx, "WASD / arrows  thrust      SHIFT  boost      SPACE  brake      hold mouse  burn to pointer",
    30, 722, 17, "#ffffff", 700);
  label(ctx, "E  scan site      F  dock at station      click planet  plot target      M  mute      R  new run",
    30, 750, 17, PALETTE.dim, 600);
  label(ctx, "Drift is free — burn, coast, then brake. Far ◆◆◆◆ sites pay most; storms and rock chew the hull.",
    30, 776, 15, PALETTE.faint, 600);
}

function drawDocked(ctx, state) {
  const x = 150;
  const y = 170;
  const w = 560;
  const h = 330;
  panel(ctx, x, y, w, h, 16);
  label(ctx, "DOCKED — HARBOR NINE", x + 28, y + 40, 27, PALETTE.cyan, 900);
  label(ctx, state.dockReport, x + 28, y + 76, 17, "#ffffff", 600);
  label(ctx, "UPGRADES — press 1, 2 or 3", x + 28, y + 116, 17, PALETTE.accent, 800);
  UPGRADES.forEach((upgrade, i) => {
    const owned = state.ship.upgrades[upgrade.id];
    const rowY = y + 152 + i * 44;
    label(ctx, "[" + upgrade.key + "] " + upgrade.name, x + 28, rowY, 19, owned ? PALETTE.mint : "#ffffff", 800);
    label(ctx, upgrade.blurb, x + 250, rowY, 16, PALETTE.dim, 600);
    label(ctx, owned ? "INSTALLED" : "◉ " + upgrade.cost, x + w - 28, rowY, 18,
      owned ? PALETTE.mint : state.ship.credits >= upgrade.cost ? PALETTE.accent : PALETTE.danger, 800, "right");
  });
  label(ctx, "Thrust or press F to undock and keep charting.", x + 28, y + h - 34, 17, PALETTE.dim, 600);
}

function drawBanner(ctx, state) {
  if (!state.message || state.messageTimer <= 0) return;
  ctx.font = font(800, 21);
  const width = ctx.measureText(state.message).width + 56;
  const x = (VIEW.width - 316 - width) / 2 + 12;
  panel(ctx, x, 152, width, 50, 25);
  label(ctx, state.message, x + width / 2, 178, 21, PALETTE.accent, 800, "center");
}

function drawEndScreen(ctx, state) {
  ctx.fillStyle = "rgba(2, 5, 14, 0.72)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const won = state.mode === "won";
  label(ctx, won ? "THE REACH IS CHARTED" : state.loseReason, VIEW.width / 2, 300, 52,
    won ? PALETTE.mint : PALETTE.danger, 900, "center");
  label(ctx, won
    ? "Eight sites on the chart and home before the sol ran out. The Silent Reach has a map now — yours."
    : "The log survives even when the ship does not. Chart a leaner route next sol.",
    VIEW.width / 2, 352, 20, "#ffffff", 600, "center");
  label(ctx, "sites charted " + state.chartedCount + " / " + RUN_RULES.chartGoal +
    "    ·    credits ◉ " + state.ship.credits +
    "    ·    samples ⬢ " + state.ship.samples +
    "    ·    fuel " + Math.ceil(state.ship.fuel) +
    "    ·    hull " + Math.ceil(state.ship.hull) + "%",
    VIEW.width / 2, 404, 21, PALETTE.accent, 800, "center");
  label(ctx, "Press R for a new run in a fresh reach", VIEW.width / 2, 458, 20, PALETTE.dim, 700, "center");
}

export function drawScene(ctx, state) {
  const { camera, world, ship, time } = state;
  drawBackdrop(ctx, state);

  for (const storm of world.storms) {
    const sx = storm.x - camera.x;
    const sy = storm.y - camera.y;
    if (sx > -storm.radius - 60 && sy > -storm.radius - 60 && sx < VIEW.width + storm.radius && sy < VIEW.height + storm.radius) {
      drawStorm(ctx, storm, sx, sy, time);
    }
  }

  const shipX = ship.x - camera.x;
  const shipY = ship.y - camera.y;
  drawTargetLine(ctx, state, shipX, shipY);

  const stationX = world.station.x - camera.x;
  const stationY = world.station.y - camera.y;
  if (stationX > -220 && stationY > -220 && stationX < VIEW.width + 220 && stationY < VIEW.height + 220) {
    drawStation(ctx, world.station, stationX, stationY, time);
  }

  for (const planet of world.planets) {
    const sx = planet.x - camera.x;
    const sy = planet.y - camera.y;
    if (sx < -220 || sy < -220 || sx > VIEW.width + 220 || sy > VIEW.height + 220) continue;
    drawPlanet(ctx, planet, sx, sy, time, state.target && planet.id === state.target.id);
  }

  for (const rock of world.asteroids) {
    const sx = rock.x - camera.x;
    const sy = rock.y - camera.y;
    if (sx < -70 || sy < -70 || sx > VIEW.width + 70 || sy > VIEW.height + 70) continue;
    drawAsteroid(ctx, rock, sx, sy);
  }

  drawParticles(ctx, state);
  drawScan(ctx, state, shipX, shipY);
  drawShip(ctx, state, shipX, shipY);

  edgeMarker(ctx, state, world.station.x, world.station.y, "HARBOR NINE", PALETTE.cyan);
  if (state.target && !state.target.charted) {
    edgeMarker(ctx, state, state.target.x, state.target.y, state.target.name.toUpperCase(), PALETTE.accent);
  }

  if (ship.fuel < 25 && state.mode === "playing" && Math.sin(time * 5) > -0.2) {
    label(ctx, "⚠ LOW FUEL — Harbor Nine or a leaner route", shipX, shipY + 58, 19, PALETTE.danger, 900, "center");
  }

  drawTopBar(ctx, state);
  drawObjective(ctx, state);
  drawLog(ctx, state);
  drawMinimap(ctx, state);
  drawTargetPanel(ctx, state);
  drawControls(ctx);
  drawBanner(ctx, state);
  if (state.docked) drawDocked(ctx, state);
  if (state.mode === "won" || state.mode === "lost") drawEndScreen(ctx, state);
}
