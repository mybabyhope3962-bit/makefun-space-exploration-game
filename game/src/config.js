// VOID CARTOGRAPHER — shared tuning, palette and naming tables.
// Every other module reads its numbers from here so balance lives in one place.

export const VIEW = { width: 1280, height: 800 };
export const WORLD = { width: 4600, height: 3400, margin: 160 };

export const SHIP_TUNING = {
  thrust: 210,          // px/s^2 under main drive
  boostThrust: 340,     // px/s^2 with Shift held
  brakeDrag: 1.9,       // velocity damping per second while braking
  spaceDrag: 0.055,     // whisper of drag so drift stays controllable
  maxSpeed: 430,
  radius: 15,
  fuelMax: 100,
  fuelPerSecond: 2.1,   // main drive burn
  boostFuelPerSecond: 5.2,
  brakeFuelPerSecond: 0.7,
};

export const RUN_RULES = {
  chartGoal: 8,         // sites to chart before the final return
  solSeconds: 720,      // one survey sol on the clock
  scanSeconds: 1.7,     // channel time for one scan
  scanRange: 210,       // px from a planet centre that still scans
  dockRange: 150,       // px from the station that allows docking
  fuelPrice: 2,         // credits per fuel unit at the station
  repairPrice: 3,       // credits per hull point at the station
  samplePrice: 26,      // credits per sample sold at the station
};

export const UPGRADES = [
  { key: "1", id: "tank", name: "AUX TANK", cost: 180, blurb: "+35 max fuel" },
  { key: "2", id: "scanner", name: "DEEP SCANNER", cost: 160, blurb: "+90 range, faster scans" },
  { key: "3", id: "plating", name: "STORM PLATING", cost: 150, blurb: "half storm and rock damage" },
];

export const PALETTE = {
  void: "#050914",
  voidDeep: "#02040a",
  panel: "rgba(8, 18, 34, 0.86)",
  panelEdge: "rgba(110, 200, 255, 0.55)",
  ink: "#eaf6ff",
  dim: "#9fc3dd",
  faint: "#5f83a3",
  accent: "#ffd166",
  cyan: "#57e6ff",
  mint: "#7dffb2",
  danger: "#ff6b7a",
  violet: "#b18cff",
};

export const PLANET_KINDS = [
  { kind: "Ocean world", colors: ["#1d6fb8", "#57c8ff", "#bdefff"], band: "#0d4d86", yield: "brine samples" },
  { kind: "Ember world", colors: ["#8a2c12", "#e06428", "#ffc46b"], band: "#5c1a08", yield: "magma glass" },
  { kind: "Ice world", colors: ["#7fb6d9", "#cfeeff", "#ffffff"], band: "#4d86ad", yield: "ancient ice cores" },
  { kind: "Jungle world", colors: ["#14532d", "#2f9e5f", "#b7ffb0"], band: "#0b3520", yield: "spore cultures" },
  { kind: "Desert world", colors: ["#9a6420", "#e0a83e", "#ffe3a3"], band: "#6e4512", yield: "sun-salt crystals" },
  { kind: "Violet gas giant", colors: ["#4b2a85", "#8a5cff", "#e2c6ff"], band: "#2e1660", yield: "storm isotopes" },
  { kind: "Crystal world", colors: ["#155e63", "#2fd4c4", "#d8fff8"], band: "#0a3a40", yield: "resonant shards" },
  { kind: "Ruined world", colors: ["#4a4238", "#8d7f68", "#e8dcc4"], band: "#2e2820", yield: "precursor relics" },
];

export const NAME_HEADS = ["Vel", "Ora", "Keth", "Mira", "Sol", "Nyx", "Aurel", "Thren", "Ilo", "Casse", "Vey", "Orin", "Luma", "Hes", "Tar", "Qira"];
export const NAME_TAILS = ["ara", "ion", "eth", "une", "aris", "ova", "ek", "ira", "os", "anthe", "ur", "elia", "on", "essa"];

export const FINDINGS = [
  "singing dunes mapped",
  "a buried relay still blinking",
  "tide-locked aurora recorded",
  "glass rain over the poles",
  "fossil reef in orbit",
  "a canyon that hums at dawn",
  "methane lakes, mirror calm",
  "ruined ring station found",
  "spores drifting like snow",
  "a second, hidden moon",
  "crystal choir in the crust",
  "warm vents under the ice",
];
