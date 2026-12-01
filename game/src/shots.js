// The screenshot scenes behind ?shot=cover|night|craft|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by an autopilot (gather by
// day, build a campfire before dusk, hold the firelight at night, swing at anything close), so
// the frame is what a real game looks like and the same seed always gives the same frame.
// A scene may then nudge a creature into view — the game's own state, rendered by the game —
// so the cover shows the whole survival loop in one frame.

import { FIELD, PLAYER, STEP } from './config.js';
import {
  ACTION_ATTACK, ACTION_CRAFT_BANDAGE, ACTION_CRAFT_FIRE, ACTION_CRAFT_STEW,
  ACTION_EAT, ACTION_GATHER,
} from './input.js';
import { EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_WIN } from './render.js';

const SAMPLE = STEP;

/** Distance between two points. */
function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * The autopilot: what a sensible keeper does. Returns { move, aim, actions } for one step.
 * `reckless` skips every survival instinct, so the end scene loses for real.
 */
function autopilot(state, reckless) {
  const player = state.player;
  let move = { x: 0, y: 0 };
  let aim = null;
  let actions = 0;
  const inv = state.inventory;

  // The nearest live threat, for aiming and fleeing.
  let threat = null;
  let threatDistance = Infinity;
  const consider = (x, y) => {
    const d = distance(x, y, player.x, player.y);
    if (d < threatDistance) {
      threatDistance = d;
      threat = { x, y };
    }
  };
  for (const wolf of state.wolves) if (wolf.active) consider(wolf.x, wolf.y);
  for (const wisp of state.wisps) if (wisp.active) consider(wisp.x, wisp.y);
  if (state.warden.active) consider(state.warden.x, state.warden.y);

  if (reckless) {
    if (threat !== null) {
      const angle = Math.atan2(threat.y - player.y, threat.x - player.x);
      move = { x: Math.cos(angle), y: Math.sin(angle) };
    }
    return { move, aim: threat, actions: 0 };
  }

  // Eat and mend before anything else.
  if (player.hunger < 35 && inv.berry > 0) actions |= ACTION_EAT;
  if (player.health < 45 && inv.herb >= 2) actions |= ACTION_CRAFT_BANDAGE;
  if (player.health < 60 && inv.berry >= 3 && inv.herb >= 1) actions |= ACTION_CRAFT_STEW;

  // Swing at anything inside reach.
  if (threat !== null && threatDistance < PLAYER.attackRange + 18) {
    aim = threat;
    actions |= ACTION_ATTACK;
  } else if (threat !== null && threatDistance < 90) {
    aim = threat;
  }

  // At night, hold the firelight; without a fire, keep moving away from the nearest wolf.
  if (state.night) {
    let fire = null;
    let fireDistance = Infinity;
    for (const f of state.campfires) {
      if (!f.active) continue;
      const d = distance(f.x, f.y, player.x, player.y);
      if (d < fireDistance) {
        fireDistance = d;
        fire = f;
      }
    }
    if (fire !== null) {
      if (fireDistance > 90) {
        const angle = Math.atan2(fire.y - player.y, fire.x - player.x);
        move = { x: Math.cos(angle), y: Math.sin(angle) };
      }
    } else if (threat !== null) {
      // No fire: flee, but bias toward the middle of the Vale so a wolf cannot pin the
      // keeper in a corner — a straight run away ends against a wall.
      const away = Math.atan2(player.y - threat.y, player.x - threat.x);
      const toCentre = Math.atan2(FIELD.height / 2 - player.y, FIELD.width / 2 - player.x);
      const blend = Math.cos(away) + Math.cos(toCentre) * 0.7;
      const blendY = Math.sin(away) + Math.sin(toCentre) * 0.7;
      const length = Math.hypot(blend, blendY) || 1;
      move = { x: blend / length, y: blendY / length };
    }
    return { move, aim, actions };
  }

  // By day: build the campfire as soon as it can be afforded, then gather.
  const hasFire = state.campfires.some((f) => f.active);
  if (!hasFire && inv.wood >= 5 && inv.stone >= 3) {
    actions |= ACTION_CRAFT_FIRE;
    return { move, aim, actions };
  }
  // Gather the nearest useful node.
  let node = null;
  let nodeDistance = Infinity;
  for (const n of state.nodes) {
    if (!n.active || n.kind === 'bramble') continue;
    const d = distance(n.x, n.y, player.x, player.y);
    if (d < nodeDistance) {
      nodeDistance = d;
      node = n;
    }
  }
  if (node !== null) {
    if (nodeDistance < PLAYER.gatherRange - 6) {
      actions |= ACTION_GATHER;
      aim = { x: node.x, y: node.y };
    } else {
      const angle = Math.atan2(node.y - player.y, node.x - player.x);
      move = { x: Math.cos(angle), y: Math.sin(angle) };
      aim = { x: node.x, y: node.y };
    }
  }
  return { move, aim, actions };
}

/** Run the autopilot for `seconds` of game time, or until the game ends. */
function playFor(world, seconds, reckless) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    const decision = autopilot(world.state, reckless);
    const events = world.step(SAMPLE, decision.move, decision.aim, decision.actions);
    if (events & EVENT_OVER) return 'over';
    if (events & EVENT_WIN) return 'win';
  }
  return 'playing';
}

/** Wake a wolf at a chosen spot, already hunting, for a composed frame. */
function placeWolf(state, x, y, wolfState) {
  for (const wolf of state.wolves) {
    if (wolf.active) continue;
    wolf.active = true;
    wolf.x = x;
    wolf.y = y;
    wolf.wx = x + 120;
    wolf.wy = y + 60;
    wolf.state = wolfState;
    wolf.health = 40;
    wolf.suspiciousTimer = 0;
    return wolf;
  }
  return null;
}

function placeWisp(state, x, y) {
  for (const wisp of state.wisps) {
    if (wisp.active) continue;
    wisp.active = true;
    wisp.x = x;
    wisp.y = y;
    wisp.health = 18;
    return wisp;
  }
  return null;
}

function firstFire(state) {
  for (const fire of state.campfires) if (fire.active) return fire;
  return null;
}

function calloutFor(state, x, y, lx, ly, label) {
  return { x, y, lx, ly, text: label };
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the best score to show,
 * and the callouts and bottom strip that narrate the frame.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'cover') {
    // Play until the keeper has a campfire and dusk is falling, then step into the night.
    let played = 0;
    while (played < 75 && !firstFire(state) && !state.over) {
      const decision = autopilot(state, false);
      world.step(SAMPLE, decision.move, decision.aim, decision.actions);
      played += SAMPLE;
    }
    // Dusk: the sky turns orange and the first wolves arrive.
    state.timeOfDay = 0.63;
    playFor(world, 2.5, false);
    // Compose the frame after the last step: the hunting wolf is placed clear of the
    // campfire's repel radius so it stays hunting, and the wisp close enough to threaten.
    const fire = firstFire(state);
    const player = state.player;
    const wolfX = Math.min(FIELD.width - 60, Math.max(60, player.x + 260));
    const wolfY = Math.min(FIELD.height - 60, Math.max(120, player.y - 140));
    const wolf = placeWolf(state, wolfX, wolfY, 'hunting');
    placeWisp(state, player.x - 150, player.y - 90);
    const callouts = [
      calloutFor(state, player.x, player.y - 10, player.x - 260, player.y - 130, 'YOU — the Lantern-Keeper'),
    ];
    if (fire) callouts.push(calloutFor(state, fire.x, fire.y, fire.x - 40, fire.y + 120, 'CAMPFIRE — light repels wolves'));
    if (wolf) callouts.push(calloutFor(state, wolf.x, wolf.y, wolf.x - 60, wolf.y - 110, 'WOLF — hunting! Get to the fire'));
    const bush = state.nodes.find((n) => n.active && n.kind === 'berry');
    if (bush) callouts.push(calloutFor(state, bush.x, bush.y, bush.x + 60, bush.y + 110, 'BERRIES — eat (Q) to fight hunger'));
    return {
      screen: SCREEN_PLAY,
      best: 0,
      callouts,
      strip: 'DUSK, DAY 1 — a wolf hunts as the keeper swings at a wisp; the campfire is the only safe ground.',
    };
  }
  if (name === 'night') {
    // Play into the second night, when the Warden walks and the wolves hunt in earnest.
    playFor(world, 100, false);
    state.timeOfDay = 0.8;
    // One step lets the world notice it is night: the Warden and the wolves arrive.
    world.step(SAMPLE, { x: 0, y: 0 }, null, 0);
    const player = state.player;
    const fire = firstFire(state);
    if (fire) {
      player.x = fire.x + 60;
      player.y = fire.y + 40;
    }
    const warden = state.warden;
    if (warden.active) {
      // Beside the keeper, not above: the Warden's nameplate must clear the HUD bar.
      warden.x = Math.min(FIELD.width - 80, player.x + 300);
      warden.y = Math.min(500, Math.max(220, player.y + 30));
    }
    const wolf = placeWolf(state, player.x - 220, player.y + 90, 'suspicious');
    const callouts = [];
    if (warden.active) callouts.push(calloutFor(state, warden.x, warden.y - 30, warden.x - 120, warden.y - 120, 'THE NIGHT WARDEN — 3 spear hits drive it off'));
    if (fire) callouts.push(calloutFor(state, fire.x, fire.y, fire.x + 40, fire.y + 120, 'FIRELIGHT — wolves will not cross it'));
    if (wolf) callouts.push(calloutFor(state, wolf.x, wolf.y, wolf.x - 80, wolf.y - 100, 'WOLF — suspicious "?" — it has not committed yet'));
    return {
      screen: SCREEN_PLAY,
      best: 0,
      callouts,
      strip: 'NIGHT 2 — the Warden walks the Vale. Hold the firelight, watch the "?" before it becomes "!".',
    };
  }
  if (name === 'craft') {
    // A bright morning: the keeper works a pine while the fire burns and the pack fills.
    playFor(world, 30, false);
    const player = state.player;
    // A fresh pine in the middle of the field, so the gathering sits in the frame's centre:
    // wake an unused node slot as a tree (the game's own state, rendered by the game).
    let tree = null;
    for (const n of state.nodes) {
      if (!n.active) {
        n.active = true;
        n.kind = 'tree';
        n.x = 600;
        n.y = 470;
        n.hp = 3;
        n.maxHp = 3;
        n.wobble = 0;
        tree = n;
        break;
      }
    }
    if (tree === null) tree = state.nodes.find((n) => n.active && n.kind === 'tree');
    if (tree) {
      player.x = tree.x;
      player.y = tree.y + 56;
      world.startGather();
      player.gatherTimer = 0.3;
    }
    const fire = firstFire(state);
    const callouts = [];
    if (tree) callouts.push(calloutFor(state, tree.x, tree.y - 20, tree.x - 220, tree.y - 110, 'PINE — chop (E) for WOOD'));
    if (fire) callouts.push(calloutFor(state, fire.x, fire.y, fire.x + 30, fire.y + 110, 'CAMPFIRE — built from 5 wood + 3 stone'));
    callouts.push(calloutFor(state, player.x, player.y - 10, player.x + 40, player.y - 130, 'GATHERING — hold E, watch the ring fill'));
    return {
      screen: SCREEN_PLAY,
      best: 0,
      callouts,
      strip: 'MORNING, DAY 1 — gather wood and stone by daylight; everything you build tonight starts here.',
    };
  }
  // The end: a reckless keeper walks toward the wolves, gathers nothing, eats nothing.
  const result = playFor(world, 400, true);
  return {
    screen: result === 'win' ? SCREEN_WIN : SCREEN_OVER,
    best: 0,
    callouts: [],
    strip: '',
  };
}
