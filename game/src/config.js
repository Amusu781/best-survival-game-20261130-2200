// Every tuning number, colour and recipe in one place. The playfield is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends on screen size.
// Emberfall: survive 5 days in the Ashen Vale. Each day is a new realm; each night a Warden hunts.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One full day (dawn to dawn) in seconds of play. Day is safe-ish; night hunts. */
export const DAY_LENGTH = 90;
export const NIGHT_START = 0.62; // fraction of the day when dusk falls; night runs until dawn

export const PLAYER = {
  radius: 16,
  speed: 205,
  speedUpgraded: 245,
  maxHealth: 100,
  maxHunger: 100,
  hungerDrain: 0.55, // hunger lost per second while walking
  hungerDrainIdle: 0.28,
  starveDamage: 2.5, // health lost per second at 0 hunger
  gatherRange: 64,
  gatherTime: 0.55, // seconds held on a node to gather it
  attackRange: 58,
  attackArc: 1.15, // radians either side of the facing angle
  attackCooldown: 0.42,
  spearDamage: 34,
  torchDamage: 12,
  invulnerable: 0.9,
  lanternRadius: 150, // light the player always carries
  torchRadius: 235, // light while a torch is lit
};

/** The five realms, one per day: name, palette and what changes. */
export const REALMS = [
  { name: 'Ember Meadow', sky: ['#ffd9a0', '#ff9d5c', '#2c1a3e'], ground: '#5d7a3a', groundDark: '#3e5a28', tree: '#2f5d2a', accent: '#e8a13c', weather: 'ash' },
  { name: 'Pinewood', sky: ['#bfe3ff', '#7fb2d9', '#16283e'], ground: '#4a6b35', groundDark: '#33501f', tree: '#1e4a22', accent: '#7fc4ff', weather: 'rain' },
  { name: 'Ashen Hollow', sky: ['#e8c9a0', '#c97e4a', '#241a30'], ground: '#6b5a44', groundDark: '#4c3f30', tree: '#3a2f22', accent: '#ff7a3c', weather: 'ash' },
  { name: 'Frost Ridge', sky: ['#d8ecff', '#9fc4e8', '#101c33'], ground: '#8fa3b8', groundDark: '#6b7f96', tree: '#2c4a5e', accent: '#a8d8ff', weather: 'snow' },
  { name: 'Ember Peak', sky: ['#ffc98a', '#e85c2e', '#1c0f28'], ground: '#5a3a30', groundDark: '#3e2820', tree: '#4a1e16', accent: '#ff5c1e', weather: 'embers' },
];

export const NODES = {
  tree: { kind: 'tree', yield: { wood: 3 }, hp: 3, color: '#2f5d2a', label: 'PINE — chop for WOOD' },
  rock: { kind: 'rock', yield: { stone: 2 }, hp: 3, color: '#8d8d96', label: 'ROCK — mine for STONE' },
  berry: { kind: 'berry', yield: { berry: 3 }, hp: 1, color: '#c94f6d', label: 'BERRY BUSH — pick to EAT' },
  herb: { kind: 'herb', yield: { herb: 2 }, hp: 1, color: '#7fc46a', label: 'MOONHERB — heals & crafts' },
  bramble: { kind: 'bramble', yield: {}, hp: 99, color: '#5a3a5e', label: 'THORN BRAMBLE — hurts to touch!' },
};

/** Crafting recipes: what each build costs and what it does. */
export const RECIPES = {
  campfire: { name: 'Campfire', cost: { wood: 5, stone: 3 }, key: '1', desc: 'Light repels wolves · cook stew here' },
  torch: { name: 'Torch', cost: { wood: 2, herb: 1 }, key: '2', desc: 'Bigger light · +attack · scares wisps' },
  spear: { name: 'Spear', cost: { wood: 3, stone: 2 }, key: '3', desc: 'Strong attack · drives off the Warden' },
  stew: { name: 'Berry Stew', cost: { berry: 3, herb: 1 }, key: '4', desc: 'Cook at a campfire · +45 hunger, +20 health' },
  bandage: { name: 'Bandage', cost: { herb: 2 }, key: '5', desc: '+30 health, anywhere' },
};

export const WOLF = {
  radius: 15,
  patrolSpeed: 55,
  chaseSpeed: 165,
  sightRange: 210,
  nightSightRange: 300,
  aggroRange: 120, // closer than this and it hunts, day or night
  damage: 14,
  attackCooldown: 1.1,
  health: 40,
  // A wolf gives up the chase when the player is this far away, or near a fire.
  giveUpRange: 340,
  fireRepel: 170, // wolves will not come closer to a lit campfire than this
};

export const WISP = {
  radius: 11,
  speed: 95,
  sightRange: 260,
  damage: 8,
  health: 18,
  // Wisps drift toward the player's light at night and burst when close.
  burstRange: 42,
};

export const WARDEN = {
  radius: 30,
  speed: 120,
  damage: 26,
  health: 220,
  attackCooldown: 1.4,
  // The Night Warden arrives at dusk on every night and leaves at dawn.
  spawnAtNight: true,
};

export const CAMPFIRE = { radius: 26, lightRadius: 210, fuelSeconds: 9999, cookRange: 90 };

export const START = {
  wood: 0, stone: 0, berry: 2, herb: 1,
  health: 100, hunger: 85,
};

export const SCORE = {
  gather: 5, craft: 25, wolfDriven: 40, wispBurst: 15, nightSurvived: 150, daySurvived: 100, wardenDriven: 200,
};

export const PALETTE = {
  backdrop: '#0d0a14',
  panel: 'rgba(16, 12, 26, 0.82)',
  panelEdge: '#e8a13c',
  text: '#f5ead6',
  muted: '#c9b896',
  danger: '#ff5c4a',
  good: '#7fc46a',
  gold: '#f2c94c',
  health: '#e5534b',
  hunger: '#f2a94c',
  night: 'rgba(8, 8, 26, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall.best';

/** The three modes on the title screen. */
export const MODES = {
  story: { name: 'STORY', desc: 'Survive 5 nights · the Warden comes each dusk' },
  endless: { name: 'ENDLESS', desc: 'Nights get harder forever · how long can you last?' },
  practice: { name: 'PRACTICE', desc: 'No wolves, no hunger drain · learn the Vale' },
};
