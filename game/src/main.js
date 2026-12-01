// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, play, paused, game over and victory.
//
// ?seed=N fixes the Vale's layout. ?shot=cover|night|craft|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
// ?mode=story|endless|practice starts straight into that mode.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_CRAFT, EVENT_DAWN, EVENT_EAT, EVENT_GATHER, EVENT_NIGHT, EVENT_OVER, EVENT_WARDEN, EVENT_WIN,
  createWorld,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_CRAFT_FIRE, ACTION_CRAFT_SPEAR,
  ACTION_CRAFT_TORCH, ACTION_PAUSE, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';
import { playSound, SOUNDS, unlockAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const modeParam = params.get('mode');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const startMode = modeParam === 'endless' || modeParam === 'practice' ? modeParam : 'story';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), startMode);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // A read-only peek at the staged state, for the maker's screenshot checks.
  window.__debugState = () => {
    const s = world.state;
    return {
      screen: scene.screen, day: s.day, timeOfDay: Number(s.timeOfDay.toFixed(2)), night: s.night,
      player: { x: Math.round(s.player.x), y: Math.round(s.player.y), health: Math.round(s.player.health), hunger: Math.round(s.player.hunger) },
      inventory: s.inventory, score: s.score, over: s.over, won: s.won,
      wolves: s.wolves.filter((w) => w.active).map((w) => ({ x: Math.round(w.x), y: Math.round(w.y), state: w.state })),
      wisps: s.wisps.filter((w) => w.active).length,
      warden: s.warden.active,
      campfires: s.campfires.filter((f) => f.active).length,
      nodes: s.nodes.filter((n) => n.active).length,
    };
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.state.elapsed, {
      callouts: scene.callouts,
      strip: scene.strip,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let mode = startMode;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame(nextMode) {
    mode = nextMode;
    world.state.mode = nextMode;
    world.reset();
    accumulator = 0;
    pendingActions = 0;
    screen = SCREEN_PLAY;
    unlockAudio();
    announce(`Playing Emberfall, ${nextMode} mode. Gather before dusk.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    playSound(SOUNDS.over);
    announce(`The Vale claims you. Score ${world.state.score}. Best ${best}.`);
  }

  function winGame() {
    screen = SCREEN_WIN;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    playSound(SOUNDS.win);
    announce(`You survived all five nights. Score ${world.state.score}.`);
  }

  function handleTitleKeys(actions) {
    if (actions & ACTION_CRAFT_FIRE) startGame('story');
    else if (actions & ACTION_CRAFT_TORCH) startGame('endless');
    else if (actions & ACTION_CRAFT_SPEAR) startGame('practice');
    else if (actions & ACTION_CONFIRM) startGame(mode);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (screen === SCREEN_TITLE) {
      handleTitleKeys(actions);
      pendingActions = 0;
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      pendingActions = 0;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      pendingActions = 0;
      announce('Playing.');
    } else if (actions & ACTION_CONFIRM && (screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      if (screen === SCREEN_WIN) startGame('endless');
      else startGame(mode);
    }
    // The world reads the same flags during play; pass them through below.
    pendingActions = actions;
  }

  let pendingActions = 0;

  function step() {
    // The title screen shows the Vale at rest: the world does not advance behind it, so
    // nothing can hunt the keeper before the game has even started.
    if (screen !== SCREEN_PLAY) return;
    const actions = pendingActions;
    pendingActions = 0;
    const mouse = input.mouse;
    const aim = mouse.inside ? renderer.toField(mouse.x, mouse.y) : null;
    const events = world.step(STEP, input.moveVector(), aim, actions);
    if (events & EVENT_GATHER) playSound(SOUNDS.gather);
    if (events & EVENT_CRAFT) playSound(SOUNDS.craft);
    if (events & EVENT_EAT) playSound(SOUNDS.eat);
    if (events & EVENT_NIGHT) {
      playSound(SOUNDS.night);
      announce('Night falls. The Warden walks.');
    }
    if (events & EVENT_WARDEN) playSound(SOUNDS.warden);
    if (events & EVENT_DAWN) {
      playSound(SOUNDS.dawn);
      announce(`Dawn of day ${world.state.day}.`);
    }
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_WIN) winGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // The first click or key press unlocks audio and starts the game from the title screen.
  canvas.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  announce('Emberfall. Press Space to play, or 1 story, 2 endless, 3 practice.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
