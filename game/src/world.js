// The game's rules and state, with no drawing and no browser in it: the player, the Vale's
// gatherable nodes, the day/night cycle, crafting, and the creatures that hunt at night.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns, except the short message log.

import {
  CAMPFIRE, DAY_LENGTH, FIELD, NIGHT_START, NODES, PLAYER, REALMS, RECIPES,
  SCORE, START, WARDEN, WISP, WOLF,
} from './config.js';
import {
  ACTION_ATTACK, ACTION_CRAFT_BANDAGE, ACTION_CRAFT_FIRE, ACTION_CRAFT_SPEAR,
  ACTION_CRAFT_STEW, ACTION_CRAFT_TORCH, ACTION_EAT, ACTION_GATHER,
} from './input.js';
import { pick, range } from './random.js';

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BERRY = 'berry';
export const KIND_HERB = 'herb';
export const KIND_BRAMBLE = 'bramble';

export const EVENT_HIT = 1;
export const EVENT_GATHER = 2;
export const EVENT_CRAFT = 4;
export const EVENT_OVER = 8;
export const EVENT_WIN = 16;
export const EVENT_NIGHT = 32;
export const EVENT_DAWN = 64;
export const EVENT_WARDEN = 128;
export const EVENT_EAT = 256;

const WOLF_PATROL = 'patrol';
const WOLF_SUSPICIOUS = 'suspicious';
const WOLF_HUNTING = 'hunting';

const NODE_COUNT = 26;
const WOLF_POOL = 8;
const WISP_POOL = 6;
const MAX_CAMPFIRES = 6;
const MESSAGES_MAX = 4;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clampToField(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createWorld(random, mode) {
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2 + 80, radius: PLAYER.radius,
    facing: -Math.PI / 2, health: START.health, hunger: START.hunger,
    invulnerable: 0, attackCooldown: 0, gatherTimer: 0, gatherTarget: null,
    swingTimer: 0, swingAngle: 0, hasTorch: false, hasSpear: false, speedUpgraded: false,
    moving: false, brambleCooldown: 0, rockCooldown: 0,
  };
  const inventory = { wood: START.wood, stone: START.stone, berry: START.berry, herb: START.herb };
  const nodes = [];
  for (let index = 0; index < NODE_COUNT; index += 1) {
    nodes.push({ active: false, kind: KIND_TREE, x: 0, y: 0, hp: 1, maxHp: 1, wobble: 0 });
  }
  const wolves = [];
  for (let index = 0; index < WOLF_POOL; index += 1) {
    wolves.push({
      active: false, x: 0, y: 0, state: WOLF_PATROL, health: WOLF.health,
      wx: 0, wy: 0, wait: 0, suspiciousTimer: 0, attackCooldown: 0, flash: 0, seed: 0,
    });
  }
  const wisps = [];
  for (let index = 0; index < WISP_POOL; index += 1) {
    wisps.push({ active: false, x: 0, y: 0, health: WISP.health, phase: 0, flash: 0 });
  }
  const warden = {
    active: false, x: 0, y: 0, health: WARDEN.health, attackCooldown: 0, flash: 0, spearHits: 0,
  };
  const campfires = [];
  for (let index = 0; index < MAX_CAMPFIRES; index += 1) {
    campfires.push({ active: false, x: 0, y: 0, flame: 0 });
  }
  // Telegraph circles where rocks are about to fall, then the falling rocks themselves.
  const hazards = [];
  for (let index = 0; index < 4; index += 1) {
    hazards.push({ active: false, x: 0, y: 0, timer: 0, stage: 0 });
  }
  const messages = [];
  const state = {
    player, inventory, nodes, wolves, wisps, warden, campfires, hazards, messages,
    day: 1, timeOfDay: 0.08, night: false, score: 0, elapsed: 0,
    gathered: 0, crafted: 0, wolvesDriven: 0, wispsBurst: 0, nightsSurvived: 0,
    mode, won: false, over: false, wardenTonight: false, stormTimer: 18, hazardTimer: 12,
    weatherSeed: 0, regrowTimer: 14,
  };

  function realm() {
    return REALMS[Math.min(state.day - 1, REALMS.length - 1)];
  }

  function message(text) {
    messages.unshift({ text, ttl: 5 });
    if (messages.length > MESSAGES_MAX) messages.pop();
  }

  function freeNode() {
    for (let index = 0; index < nodes.length; index += 1) if (!nodes[index].active) return nodes[index];
    return null;
  }

  function placeNode(kind, x, y) {
    const node = freeNode();
    if (node === null) return;
    const def = NODES[kind];
    node.active = true;
    node.kind = kind;
    node.x = x;
    node.y = y;
    node.hp = def.hp;
    node.maxHp = def.hp;
    node.wobble = random() * Math.PI * 2;
  }

  function scatterNodes(count) {
    const kinds = [KIND_TREE, KIND_TREE, KIND_TREE, KIND_ROCK, KIND_ROCK, KIND_BERRY, KIND_BERRY, KIND_HERB, KIND_BRAMBLE, KIND_BRAMBLE];
    for (let index = 0; index < count; index += 1) {
      const x = 70 + random() * (FIELD.width - 140);
      const y = 120 + random() * (FIELD.height - 200);
      if (distance(x, y, player.x, player.y) < 120) continue;
      placeNode(pick(random, kinds), x, y);
    }
  }

  function nearestNode(maxRange) {
    let best = null;
    let bestDistance = maxRange;
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (!node.active) continue;
      const d = distance(node.x, node.y, player.x, player.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = node;
      }
    }
    return best;
  }

  function nearestCampfire(maxRange) {
    let best = null;
    let bestDistance = maxRange;
    for (let index = 0; index < campfires.length; index += 1) {
      const fire = campfires[index];
      if (!fire.active) continue;
      const d = distance(fire.x, fire.y, player.x, player.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = fire;
      }
    }
    return best;
  }

  function nearestFireDistance() {
    let best = Infinity;
    for (let index = 0; index < campfires.length; index += 1) {
      const fire = campfires[index];
      if (!fire.active) continue;
      best = Math.min(best, distance(fire.x, fire.y, player.x, player.y));
    }
    return best;
  }

  function freeCampfire() {
    for (let index = 0; index < campfires.length; index += 1) if (!campfires[index].active) return campfires[index];
    return campfires[0];
  }

  function canAfford(cost) {
    for (const key of Object.keys(cost)) if (inventory[key] < cost[key]) return false;
    return true;
  }

  function pay(cost) {
    for (const key of Object.keys(cost)) inventory[key] -= cost[key];
  }

  function hurtPlayer(damage) {
    if (player.invulnerable > 0 || state.over) return false;
    player.health -= damage;
    player.invulnerable = PLAYER.invulnerable;
    return true;
  }

  function spawnWolf() {
    for (let index = 0; index < wolves.length; index += 1) {
      const wolf = wolves[index];
      if (wolf.active) continue;
      const edge = Math.floor(random() * 4);
      wolf.x = edge === 0 ? 40 : edge === 1 ? FIELD.width - 40 : 40 + random() * (FIELD.width - 80);
      wolf.y = edge === 2 ? 60 : edge === 3 ? FIELD.height - 40 : 60 + random() * (FIELD.height - 120);
      wolf.active = true;
      wolf.state = WOLF_PATROL;
      wolf.health = WOLF.health + (state.day - 1) * 8;
      wolf.wx = clampToField(wolf.x + range(random, -260, 260), 40, FIELD.width - 40);
      wolf.wy = clampToField(wolf.y + range(random, -160, 160), 60, FIELD.height - 40);
      wolf.wait = 0;
      wolf.suspiciousTimer = 0;
      wolf.attackCooldown = 0;
      wolf.flash = 0;
      wolf.seed = random() * Math.PI * 2;
      return wolf;
    }
    return null;
  }

  function spawnWisp() {
    for (let index = 0; index < wisps.length; index += 1) {
      const wisp = wisps[index];
      if (wisp.active) continue;
      wisp.active = true;
      wisp.x = range(random, 60, FIELD.width - 60);
      wisp.y = range(random, 70, 220);
      wisp.health = WISP.health;
      wisp.phase = random() * Math.PI * 2;
      wisp.flash = 0;
      return wisp;
    }
    return null;
  }

  function spawnWarden() {
    warden.active = true;
    warden.x = FIELD.width / 2;
    warden.y = 80;
    warden.health = WARDEN.health + (state.day - 1) * 40;
    warden.attackCooldown = 0;
    warden.flash = 0;
    warden.spearHits = 0;
    state.wardenTonight = true;
  }

  function nightBegins() {
    state.night = true;
    const wolfCount = mode === 'practice' ? 0 : Math.min(2 + state.day, WOLF_POOL);
    for (let index = 0; index < wolfCount; index += 1) spawnWolf();
    const wispCount = mode === 'practice' ? 0 : Math.min(1 + state.day, WISP_POOL);
    for (let index = 0; index < wispCount; index += 1) spawnWisp();
    if (mode !== 'practice') spawnWarden();
    message('Night falls — the Warden walks. Stay by the fire!');
  }

  function dawnBreaks() {
    state.night = false;
    state.nightsSurvived += 1;
    state.score += SCORE.nightSurvived;
    for (let index = 0; index < wolves.length; index += 1) wolves[index].active = false;
    for (let index = 0; index < wisps.length; index += 1) wisps[index].active = false;
    warden.active = false;
    state.wardenTonight = false;
    if (mode === 'story' && state.day >= 5) {
      state.won = true;
      return;
    }
    state.day += 1;
    state.score += SCORE.daySurvived;
    message(`Dawn of Day ${state.day} — ${realm().name}. You survived the night!`);
    scatterNodes(8);
  }

  /** Gather the node the player is channelling on; called while E is held near it. */
  function gather(dt) {
    const node = player.gatherTarget;
    if (node === null || !node.active) {
      player.gatherTarget = null;
      player.gatherTimer = 0;
      return 0;
    }
    if (distance(node.x, node.y, player.x, player.y) > PLAYER.gatherRange + 14) {
      player.gatherTarget = null;
      player.gatherTimer = 0;
      return 0;
    }
    player.gatherTimer += dt;
    if (player.gatherTimer < PLAYER.gatherTime) return 0;
    player.gatherTimer = 0;
    node.hp -= 1;
    node.wobble = random() * Math.PI * 2;
    const def = NODES[node.kind];
    if (node.hp <= 0) {
      node.active = false;
      for (const key of Object.keys(def.yield)) {
        inventory[key] += def.yield[key];
        state.gathered += def.yield[key];
      }
      state.score += SCORE.gather;
      const got = Object.entries(def.yield).map(([key, value]) => `+${value} ${key}`).join(', ');
      message(`Gathered ${got}`);
      return EVENT_GATHER;
    }
    return 0;
  }

  /** Start gathering the nearest node in range, if any. Brambles are never a target: they bite,
   * they are not loot, so the nearest gatherable node is the target even when a bramble is
   * closer. Re-pressing E on the same node keeps the channel going: the timer is reset only
   * when the target changes. */
  function startGather() {
    let node = null;
    let nodeDistance = PLAYER.gatherRange;
    for (let index = 0; index < nodes.length; index += 1) {
      const candidate = nodes[index];
      if (!candidate.active || candidate.kind === KIND_BRAMBLE) continue;
      const d = distance(candidate.x, candidate.y, player.x, player.y);
      if (d < nodeDistance) {
        nodeDistance = d;
        node = candidate;
      }
    }
    if (node === null) return;
    if (player.gatherTarget !== node) {
      player.gatherTarget = node;
      player.gatherTimer = 0;
    }
  }

  /** Swing the torch or spear toward `angle`. Hits wolves, wisps and the Warden in the arc. */
  function attack(angle) {
    if (player.attackCooldown > 0) return 0;
    player.attackCooldown = PLAYER.attackCooldown;
    player.swingTimer = 0.22;
    player.swingAngle = angle;
    player.facing = angle;
    const damage = player.hasSpear ? PLAYER.spearDamage : PLAYER.torchDamage;
    let hitAnything = false;
    const hit = (x, y, radius) => {
      const d = distance(x, y, player.x, player.y);
      if (d > PLAYER.attackRange + radius) return false;
      let delta = Math.atan2(y - player.y, x - player.x) - angle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      return Math.abs(delta) < PLAYER.attackArc;
    };
    for (let index = 0; index < wolves.length; index += 1) {
      const wolf = wolves[index];
      if (!wolf.active || !hit(wolf.x, wolf.y, WOLF.radius)) continue;
      wolf.health -= damage;
      wolf.flash = 0.18;
      hitAnything = true;
      if (wolf.health <= 0) {
        wolf.active = false;
        state.wolvesDriven += 1;
        state.score += SCORE.wolfDriven;
        message('Wolf driven off! +40');
      }
    }
    for (let index = 0; index < wisps.length; index += 1) {
      const wisp = wisps[index];
      if (!wisp.active || !hit(wisp.x, wisp.y, WISP.radius)) continue;
      wisp.health -= damage;
      wisp.flash = 0.18;
      hitAnything = true;
      if (wisp.health <= 0) {
        wisp.active = false;
        state.wispsBurst += 1;
        state.score += SCORE.wispBurst;
        message('Wisp scattered! +15');
      }
    }
    if (warden.active && hit(warden.x, warden.y, WARDEN.radius)) {
      warden.health -= damage;
      warden.flash = 0.18;
      hitAnything = true;
      if (player.hasSpear) warden.spearHits += 1;
      if (warden.health <= 0 || warden.spearHits >= 3) {
        warden.active = false;
        state.score += SCORE.wardenDriven;
        message('The Warden retreats into the dark! +200');
      }
    }
    return hitAnything ? EVENT_GATHER : 0;
  }

  function craft(recipeKey) {
    const recipe = RECIPES[recipeKey];
    if (!recipe) return 0;
    if (recipeKey === 'torch' && player.hasTorch) {
      message('You already carry a torch.');
      return 0;
    }
    if (recipeKey === 'spear' && player.hasSpear) {
      message('You already carry a spear.');
      return 0;
    }
    if (recipeKey === 'stew' && nearestCampfire(CAMPFIRE.cookRange) === null) {
      message('Stew must be cooked at a campfire (stand close, press 1 to build one).');
      return 0;
    }
    if (!canAfford(recipe.cost)) {
      const missing = Object.entries(recipe.cost)
        .filter(([key, value]) => inventory[key] < value)
        .map(([key, value]) => `${value - inventory[key]} more ${key}`)
        .join(', ');
      message(`Need ${missing} for ${recipe.name}.`);
      return 0;
    }
    pay(recipe.cost);
    state.crafted += 1;
    state.score += SCORE.craft;
    if (recipeKey === 'campfire') {
      const fire = freeCampfire();
      fire.active = true;
      fire.x = clampToField(player.x + Math.cos(player.facing) * 52, 40, FIELD.width - 40);
      fire.y = clampToField(player.y + Math.sin(player.facing) * 52, 80, FIELD.height - 40);
      fire.flame = random() * Math.PI * 2;
      message('Campfire built — its light keeps wolves back. Cook stew here!');
    } else if (recipeKey === 'torch') {
      player.hasTorch = true;
      message('Torch lit — wider light, stronger swing, wisps fear it.');
    } else if (recipeKey === 'spear') {
      player.hasSpear = true;
      message('Spear crafted — three good hits drive off the Warden.');
    } else if (recipeKey === 'stew') {
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + 45);
      player.health = Math.min(PLAYER.maxHealth, player.health + 20);
      message('Berry stew — warm, sweet, +45 hunger.');
    } else if (recipeKey === 'bandage') {
      player.health = Math.min(PLAYER.maxHealth, player.health + 30);
      message('Bandage — +30 health.');
    }
    return EVENT_CRAFT;
  }

  function eatBerry() {
    if (inventory.berry <= 0) {
      message('No berries — pick a berry bush (E) to eat.');
      return 0;
    }
    inventory.berry -= 1;
    player.hunger = Math.min(PLAYER.maxHunger, player.hunger + 18);
    player.health = Math.min(PLAYER.maxHealth, player.health + 4);
    message('Ate a berry. +18 hunger.');
    return EVENT_EAT;
  }

  /** One wolf's brain: patrol a waypoint, get suspicious, then hunt — and give up near fire. */
  function stepWolf(wolf, dt) {
    if (wolf.flash > 0) wolf.flash -= dt;
    if (wolf.attackCooldown > 0) wolf.attackCooldown -= dt;
    const dPlayer = distance(wolf.x, wolf.y, player.x, player.y);
    const fireDistance = nearestFireDistance();
    const sight = state.night ? WOLF.nightSightRange : WOLF.sightRange;
    const nearFire = fireDistance < WOLF.fireRepel;
    // A wolf will not hunt while the player stands in firelight: detection is recoverable.
    if (wolf.state === WOLF_HUNTING && (nearFire || dPlayer > WOLF.giveUpRange)) {
      wolf.state = WOLF_PATROL;
      wolf.wx = clampToField(wolf.x + range(random, -200, 200), 40, FIELD.width - 40);
      wolf.wy = clampToField(wolf.y + range(random, -140, 140), 60, FIELD.height - 40);
      return;
    }
    if (wolf.state === WOLF_PATROL) {
      if (!nearFire && (dPlayer < WOLF.aggroRange || (dPlayer < sight && state.night))) {
        wolf.state = WOLF_SUSPICIOUS;
        wolf.suspiciousTimer = 1.1;
      } else {
        const dWaypoint = distance(wolf.x, wolf.y, wolf.wx, wolf.wy);
        if (wolf.wait > 0) {
          wolf.wait -= dt;
        } else if (dWaypoint < 24) {
          wolf.wait = range(random, 0.8, 2.4);
          wolf.wx = clampToField(wolf.x + range(random, -260, 260), 40, FIELD.width - 40);
          wolf.wy = clampToField(wolf.y + range(random, -160, 160), 60, FIELD.height - 40);
        } else {
          const angle = Math.atan2(wolf.wy - wolf.y, wolf.wx - wolf.x);
          wolf.x += Math.cos(angle) * WOLF.patrolSpeed * dt;
          wolf.y += Math.sin(angle) * WOLF.patrolSpeed * dt;
        }
      }
      return;
    }
    if (wolf.state === WOLF_SUSPICIOUS) {
      wolf.suspiciousTimer -= dt;
      // Stare at the player while deciding: if they run or reach firelight, it lets go.
      if (nearFire || dPlayer > sight) {
        wolf.state = WOLF_PATROL;
      } else if (wolf.suspiciousTimer <= 0) {
        wolf.state = WOLF_HUNTING;
      }
      return;
    }
    // Hunting: run the player down, bite when close.
    const angle = Math.atan2(player.y - wolf.y, player.x - wolf.x);
    wolf.x += Math.cos(angle) * WOLF.chaseSpeed * dt;
    wolf.y += Math.sin(angle) * WOLF.chaseSpeed * dt;
    if (dPlayer < WOLF.radius + player.radius + 6 && wolf.attackCooldown <= 0) {
      wolf.attackCooldown = WOLF.attackCooldown;
      if (hurtPlayer(WOLF.damage)) message('Bitten by a wolf! -14 health');
    }
  }

  function stepWisp(wisp, dt) {
    if (wisp.flash > 0) wisp.flash -= dt;
    wisp.phase += dt * 3;
    const dPlayer = distance(wisp.x, wisp.y, player.x, player.y);
    const lightRadius = player.hasTorch ? PLAYER.torchRadius : PLAYER.lanternRadius;
    // Wisps drift toward the player's light, but a lit torch holds them at arm's length.
    const angle = Math.atan2(player.y - wisp.y, player.x - wisp.x);
    const speed = WISP.speed * (player.hasTorch && dPlayer < lightRadius ? -0.6 : 1);
    wisp.x += Math.cos(angle) * speed * dt + Math.cos(wisp.phase) * 14 * dt;
    wisp.y += Math.sin(angle) * speed * dt + Math.sin(wisp.phase * 1.3) * 14 * dt;
    if (dPlayer < WISP.burstRange) {
      wisp.active = false;
      if (hurtPlayer(WISP.damage)) message('A wisp burst against you! -8 health');
    }
  }

  function stepWarden(dt) {
    if (warden.flash > 0) warden.flash -= dt;
    if (warden.attackCooldown > 0) warden.attackCooldown -= dt;
    const dPlayer = distance(warden.x, warden.y, player.x, player.y);
    const fireDistance = nearestFireDistance();
    // The Warden circles firelight but will not step into it: a campfire is a shield.
    if (fireDistance < WOLF.fireRepel + 40 && dPlayer > 130) {
      const angle = Math.atan2(warden.y - player.y, warden.x - player.x);
      warden.x += Math.cos(angle) * WARDEN.speed * 0.5 * dt;
      warden.y += Math.sin(angle) * WARDEN.speed * 0.5 * dt;
      return;
    }
    const angle = Math.atan2(player.y - warden.y, player.x - warden.x);
    warden.x += Math.cos(angle) * WARDEN.speed * dt;
    warden.y += Math.sin(angle) * WARDEN.speed * dt;
    if (dPlayer < WARDEN.radius + player.radius + 8 && warden.attackCooldown <= 0) {
      warden.attackCooldown = WARDEN.attackCooldown;
      if (hurtPlayer(WARDEN.damage)) message('The Warden struck you! -26 health');
    }
  }

  function stepHazard(hazard, dt) {
    if (hazard.stage === 0) {
      hazard.timer -= dt;
      if (hazard.timer <= 0) {
        hazard.stage = 1;
        hazard.timer = 0.45; // the rock falls after a short, visible warning
      }
    } else if (hazard.stage === 1) {
      hazard.timer -= dt;
      if (hazard.timer <= 0) {
        hazard.active = false;
        if (distance(hazard.x, hazard.y, player.x, player.y) < 46 && player.rockCooldown <= 0) {
          player.rockCooldown = 1;
          if (hurtPlayer(18)) message('A rockfall caught you! -18 health');
        }
      }
    }
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 80;
    player.facing = -Math.PI / 2;
    player.health = START.health;
    player.hunger = START.hunger;
    player.invulnerable = 0;
    player.attackCooldown = 0;
    player.gatherTimer = 0;
    player.gatherTarget = null;
    player.swingTimer = 0;
    player.hasTorch = false;
    player.hasSpear = false;
    player.speedUpgraded = false;
    player.brambleCooldown = 0;
    player.rockCooldown = 0;
    inventory.wood = START.wood;
    inventory.stone = START.stone;
    inventory.berry = START.berry;
    inventory.herb = START.herb;
    for (const node of nodes) node.active = false;
    for (const wolf of wolves) wolf.active = false;
    for (const wisp of wisps) wisp.active = false;
    for (const fire of campfires) fire.active = false;
    for (const hazard of hazards) hazard.active = false;
    warden.active = false;
    messages.length = 0;
    state.day = 1;
    state.timeOfDay = 0.08;
    state.night = false;
    state.score = 0;
    state.elapsed = 0;
    state.gathered = 0;
    state.crafted = 0;
    state.wolvesDriven = 0;
    state.wispsBurst = 0;
    state.nightsSurvived = 0;
    state.won = false;
    state.over = false;
    state.wardenTonight = false;
    state.stormTimer = 18;
    state.hazardTimer = 12;
    state.regrowTimer = 14;
    scatterNodes(NODE_COUNT);
    message('Day 1 — Ember Meadow. Gather wood and stone before dusk!');
  }

  /**
   * One fixed step. `move` is the normalised steering vector, `aim` the mouse position in
   * field coordinates (or null), `actions` the ACTION_* flags taken this frame. Returns events.
   */
  function step(dt, move, aim, actions) {
    let events = 0;
    if (state.over || state.won) return events;
    state.elapsed += dt;
    const wasNight = state.night;
    state.timeOfDay += dt / DAY_LENGTH;
    if (state.timeOfDay >= 1) {
      state.timeOfDay -= 1;
      if (wasNight) {
        dawnBreaks();
        events |= EVENT_DAWN;
        if (state.won) return events | EVENT_WIN;
      }
    }
    const nowNight = state.timeOfDay >= NIGHT_START; // night runs from dusk until dawn breaks
    if (nowNight && !wasNight) {
      nightBegins();
      events |= EVENT_NIGHT;
      if (state.mode !== 'practice') events |= EVENT_WARDEN;
    }
    state.night = nowNight;

    // Timers.
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.attackCooldown > 0) player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
    if (player.brambleCooldown > 0) player.brambleCooldown -= dt;
    if (player.rockCooldown > 0) player.rockCooldown -= dt;
    for (let index = 0; index < messages.length; index += 1) {
      messages[index].ttl -= dt;
      if (messages[index].ttl <= 0) messages.splice(index, 1);
    }

    // Movement and facing.
    const speed = player.speedUpgraded ? PLAYER.speedUpgraded : PLAYER.speed;
    player.moving = move.x !== 0 || move.y !== 0;
    if (player.moving) {
      player.x = clampToField(player.x + move.x * speed * dt, 24, FIELD.width - 24);
      player.y = clampToField(player.y + move.y * speed * dt, 56, FIELD.height - 24);
      if (aim === null) player.facing = Math.atan2(move.y, move.x);
      player.gatherTarget = null;
      player.gatherTimer = 0;
    }
    if (aim !== null) {
      const dx = aim.x - player.x;
      const dy = aim.y - player.y;
      if (Math.hypot(dx, dy) > 8) player.facing = Math.atan2(dy, dx);
    }

    // Hunger: drains always, faster while walking; starving hurts.
    if (mode !== 'practice') {
      const drain = player.moving ? PLAYER.hungerDrain : PLAYER.hungerDrainIdle;
      player.hunger = Math.max(0, player.hunger - drain * dt);
      if (player.hunger <= 0) {
        player.health -= PLAYER.starveDamage * dt;
        if (player.health <= 40 && random() < dt * 0.5) message('Starving! Eat berries (Q) or cook stew at a fire.');
      }
    }
    // Warmth: standing by a campfire slowly heals.
    if (nearestFireDistance() < CAMPFIRE.lightRadius * 0.75) {
      player.health = Math.min(PLAYER.maxHealth, player.health + 1.6 * dt);
    }

    // Actions.
    if (actions & ACTION_GATHER) startGather();
    if (actions & ACTION_ATTACK) attack(player.facing);
    if (actions & ACTION_EAT) events |= eatBerry();
    if (actions & ACTION_CRAFT_FIRE) events |= craft('campfire');
    if (actions & ACTION_CRAFT_TORCH) events |= craft('torch');
    if (actions & ACTION_CRAFT_SPEAR) events |= craft('spear');
    if (actions & ACTION_CRAFT_STEW) events |= craft('stew');
    if (actions & ACTION_CRAFT_BANDAGE) events |= craft('bandage');
    if (player.gatherTarget !== null) events |= gather(dt);

    // Brambles bite anyone who brushes them.
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (!node.active || node.kind !== KIND_BRAMBLE) continue;
      if (distance(node.x, node.y, player.x, player.y) < 34 && player.brambleCooldown <= 0) {
        player.brambleCooldown = 1;
        if (hurtPlayer(6)) message('Thorns! -6 health. Brambles are danger, not loot.');
      }
    }

    // Creatures.
    for (let index = 0; index < wolves.length; index += 1) {
      if (wolves[index].active) stepWolf(wolves[index], dt);
    }
    for (let index = 0; index < wisps.length; index += 1) {
      if (wisps[index].active) stepWisp(wisps[index], dt);
    }
    if (warden.active) stepWarden(dt);

    // Rockfalls on the harsh realms, telegraphed, never at the campfire.
    if (state.day >= 3 && state.night) {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = range(random, 9, 15);
        for (let index = 0; index < hazards.length; index += 1) {
          const hazard = hazards[index];
          if (hazard.active) continue;
          hazard.active = true;
          hazard.stage = 0;
          hazard.timer = 0.9;
          hazard.x = clampToField(player.x + range(random, -160, 160), 60, FIELD.width - 60);
          hazard.y = clampToField(player.y + range(random, -120, 120), 100, FIELD.height - 60);
          break;
        }
      }
    }
    for (let index = 0; index < hazards.length; index += 1) {
      if (hazards[index].active) stepHazard(hazards[index], dt);
    }

    // The Vale replenishes itself: a new pine, rock, bush or herb sprouts every so often,
    // so a keeper can never strip the world bare and then starve.
    state.regrowTimer -= dt;
    if (state.regrowTimer <= 0) {
      state.regrowTimer = range(random, 12, 20);
      scatterNodes(1);
    }

    // Storms roll through and pass: the weather is a mood, not a punishment.
    state.stormTimer -= dt;
    if (state.stormTimer <= 0) {
      state.stormTimer = range(random, 22, 40);
      state.weatherSeed = random();
      message('The weather turns — ash and wind sweep the Vale.');
    }

    if (player.health <= 0) {
      player.health = 0;
      state.over = true;
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, realm, nearestNode, nearestCampfire, startGather };
}
