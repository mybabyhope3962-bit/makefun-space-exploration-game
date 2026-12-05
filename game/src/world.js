// World generation: one seeded star system per run.
// Planets sit further out in richer tiers, so the map itself argues
// for longer, riskier routes against the fuel gauge.

import { WORLD, PLANET_KINDS, NAME_HEADS, NAME_TAILS, FINDINGS } from "./config.js";

// Small deterministic PRNG so a seed always charts the same reach.
export function makeRng(seed) {
  let state = seed >>> 0 || 1;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

function planetName(rng, used) {
  for (let tries = 0; tries < 40; tries += 1) {
    const name = pick(rng, NAME_HEADS) + pick(rng, NAME_TAILS);
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = "Reach-" + (used.size + 1);
  used.add(fallback);
  return fallback;
}

// Distance from the station decides the tier: near sites pay little,
// the far rim pays in samples, credits and stranger findings.
export function tierForDistance(distance) {
  if (distance < 1150) return 1;
  if (distance < 1850) return 2;
  if (distance < 2550) return 3;
  return 4;
}

export function generateWorld(seed) {
  const rng = makeRng(seed);
  const station = { x: 820, y: WORLD.height / 2, name: "HARBOR NINE", radius: 54 };
  const usedNames = new Set();
  const planets = [];

  // Hand-placed anchor worlds guarantee a readable opening route;
  // the rest scatter with minimum spacing.
  const anchors = [
    { x: 1420, y: 1180 }, { x: 1980, y: 2260 }, { x: 2560, y: 980 },
    { x: 3180, y: 1980 }, { x: 3860, y: 760 }, { x: 4080, y: 2680 },
  ];
  const spots = anchors.slice();
  let guard = 0;
  while (spots.length < 15 && guard < 600) {
    guard += 1;
    const x = WORLD.margin + rng() * (WORLD.width - WORLD.margin * 2);
    const y = WORLD.margin + rng() * (WORLD.height - WORLD.margin * 2);
    const farFromStation = Math.hypot(x - station.x, y - station.y) > 520;
    const farFromOthers = spots.every((s) => Math.hypot(x - s.x, y - s.y) > 560);
    if (farFromStation && farFromOthers) spots.push({ x, y });
  }

  spots.forEach((spot, index) => {
    const kind = PLANET_KINDS[index % PLANET_KINDS.length];
    const distance = Math.hypot(spot.x - station.x, spot.y - station.y);
    const tier = tierForDistance(distance);
    planets.push({
      id: index,
      name: planetName(rng, usedNames),
      kind: kind.kind,
      colors: kind.colors,
      band: kind.band,
      yieldName: kind.yield,
      x: spot.x,
      y: spot.y,
      radius: 34 + rng() * 30 + tier * 4,
      tier,
      distanceFromStation: Math.round(distance),
      samples: 1 + tier + Math.floor(rng() * 2),
      credits: 40 + tier * 55 + Math.floor(rng() * 40),
      finding: FINDINGS[index % FINDINGS.length],
      ring: rng() > 0.62,
      bandSeed: rng() * 10,
      craterSeed: Math.floor(rng() * 100000),
      charted: false,
      scanPulse: 0,
    });
  });

  // Ion storms: drifting hazard discs that shove and chew the hull.
  const storms = [];
  for (let i = 0; i < 5; i += 1) {
    storms.push({
      x: 1300 + rng() * 2900,
      y: 350 + rng() * 2700,
      radius: 190 + rng() * 150,
      driftAngle: rng() * Math.PI * 2,
      driftSpeed: 6 + rng() * 9,
      seed: rng() * 20,
    });
  }

  // Asteroid belts: loose clusters of tumbling rock.
  const asteroids = [];
  for (let cluster = 0; cluster < 7; cluster += 1) {
    const cx = 900 + rng() * 3300;
    const cy = 300 + rng() * 2800;
    const count = 7 + Math.floor(rng() * 7);
    for (let i = 0; i < count; i += 1) {
      asteroids.push({
        x: cx + (rng() - 0.5) * 460,
        y: cy + (rng() - 0.5) * 380,
        radius: 9 + rng() * 22,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.7,
        seed: Math.floor(rng() * 100000),
        vx: (rng() - 0.5) * 14,
        vy: (rng() - 0.5) * 14,
      });
    }
  }

  // Background dressing: nebula washes and three star layers.
  const nebulae = [];
  const nebulaHues = ["rgba(64, 90, 220,", "rgba(150, 60, 200,", "rgba(20, 160, 190,", "rgba(220, 110, 60,"];
  for (let i = 0; i < 9; i += 1) {
    nebulae.push({
      x: rng() * WORLD.width,
      y: rng() * WORLD.height,
      radius: 420 + rng() * 620,
      color: nebulaHues[i % nebulaHues.length],
      alpha: 0.10 + rng() * 0.10,
    });
  }
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [420, 300, 180][layer];
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        layer,
        size: 0.7 + layer * 0.8 + rng() * 1.1,
        twinkle: rng() * Math.PI * 2,
      });
    }
  }

  return { seed, station, planets, storms, asteroids, nebulae, stars };
}

export function nearestPlanet(world, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const planet of world.planets) {
    const d = Math.hypot(planet.x - x, planet.y - y) - planet.radius;
    if (d < bestDistance) {
      bestDistance = d;
      best = planet;
    }
  }
  return { planet: best, surfaceDistance: bestDistance };
}

export function richestUncharted(world) {
  let best = null;
  for (const planet of world.planets) {
    if (planet.charted) continue;
    if (!best || planet.credits + planet.samples * 30 > best.credits + best.samples * 30) best = planet;
  }
  return best;
}
