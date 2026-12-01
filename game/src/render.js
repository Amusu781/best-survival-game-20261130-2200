// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Every
// creature is drawn so its mood reads at a glance: a wolf's patrol route is a dotted line, its
// state is a "?" or "!" over its head, and its eyes change colour with its mood.

import { CAMPFIRE, FIELD, FONT, NIGHT_START, PALETTE, PLAYER, REALMS, WARDEN, WISP, WOLF } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const PANEL = { width: 640, top: 150, line: 32, bottom: 76 };
const BAR = { width: 220, height: 18 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Blend two hex colours by t (0 = a, 1 = b). */
function mix(hexA, hexB, t) {
  const a = Number.parseInt(hexA.slice(1), 16);
  const b = Number.parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Convert canvas pixels (as the mouse reports them) to field coordinates. */
  function toField(px, py) {
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  /** The sky: dawn gold, noon blue, dusk orange, night deep indigo — plus sun, moon and stars. */
  function drawSky(state, time) {
    const realm = REALMS[Math.min(state.day - 1, REALMS.length - 1)];
    const t = state.timeOfDay;
    let sky;
    if (t < 0.12) sky = mix(realm.sky[0], realm.sky[1], t / 0.12);
    else if (t < 0.5) sky = realm.sky[1];
    else if (t < NIGHT_START) sky = mix(realm.sky[1], realm.sky[0], (t - 0.5) / (NIGHT_START - 0.5));
    else if (t < 0.72) sky = mix(realm.sky[0], realm.sky[2], (t - NIGHT_START) / 0.1);
    else sky = realm.sky[2];
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun by day, moon by night, both travelling the same arc across the sky.
    const arcX = 120 + t * (FIELD.width - 240);
    const arcY = 150 - Math.sin(t * Math.PI) * 90;
    if (!state.night) {
      circle(arcX, arcY, 30, '#fff3c4');
      circle(arcX, arcY, 46, 'rgba(255, 243, 196, 0.25)');
    } else {
      circle(arcX, arcY, 24, '#e8ecff');
      circle(arcX - 9, arcY - 5, 20, sky);
      for (let index = 0; index < 40; index += 1) {
        const sx = (index * 173.3) % FIELD.width;
        const sy = (index * 97.7) % 260;
        const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.5 + index));
        context.fillStyle = `rgba(255,255,255,${(0.55 * twinkle).toFixed(2)})`;
        context.fillRect(sx, sy, 2, 2);
      }
    }
    // Distant hills, darker than the sky, give the world depth, with a treeline on the ridge.
    context.fillStyle = 'rgba(0,0,0,0.18)';
    context.beginPath();
    context.moveTo(0, 300);
    for (let x = 0; x <= FIELD.width; x += 80) context.lineTo(x, 300 - Math.sin(x * 0.008 + state.day) * 46);
    context.lineTo(FIELD.width, FIELD.height);
    context.lineTo(0, FIELD.height);
    context.closePath();
    context.fill();
    context.fillStyle = 'rgba(0,0,0,0.25)';
    for (let index = 0; index < 14; index += 1) {
      const tx = (index * 97.3 + state.day * 61) % FIELD.width;
      const ty = 300 - Math.sin(tx * 0.008 + state.day) * 46;
      const size = 14 + (index % 3) * 8;
      context.beginPath();
      context.moveTo(tx - size * 0.6, ty);
      context.lineTo(tx, ty - size);
      context.lineTo(tx + size * 0.6, ty);
      context.closePath();
      context.fill();
    }
  }

  function drawGround(state) {
    const realm = REALMS[Math.min(state.day - 1, REALMS.length - 1)];
    context.fillStyle = realm.ground;
    context.fillRect(0, 340, FIELD.width, FIELD.height - 340);
    // Grass tufts and stones: deterministic speckles so the ground reads as a place, not a slab.
    for (let index = 0; index < 90; index += 1) {
      const x = (index * 211.7 + state.day * 53) % FIELD.width;
      const y = 360 + ((index * 131.3) % (FIELD.height - 380));
      context.fillStyle = index % 3 === 0 ? realm.groundDark : 'rgba(0,0,0,0.12)';
      context.fillRect(x, y, 3, 7);
    }
    // A worn dirt path across the Vale, where the keeper walks.
    context.strokeStyle = 'rgba(60,40,20,0.35)';
    context.lineWidth = 26;
    context.beginPath();
    context.moveTo(0, 560);
    context.bezierCurveTo(400, 500, 800, 620, FIELD.width, 540);
    context.stroke();
  }

  function drawNode(node, time) {
    const sway = Math.sin(time * 1.4 + node.wobble) * 2;
    if (node.kind === 'tree') {
      context.fillStyle = '#5a3a22';
      context.fillRect(node.x - 5, node.y - 6, 10, 26);
      context.fillStyle = REALMS[0].tree;
      context.beginPath();
      context.moveTo(node.x + sway - 26, node.y - 2);
      context.lineTo(node.x + sway, node.y - 58);
      context.lineTo(node.x + sway + 26, node.y - 2);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.08)';
      context.beginPath();
      context.moveTo(node.x + sway - 18, node.y - 12);
      context.lineTo(node.x + sway, node.y - 50);
      context.lineTo(node.x + sway + 18, node.y - 12);
      context.closePath();
      context.fill();
    } else if (node.kind === 'rock') {
      context.fillStyle = '#8d8d96';
      context.beginPath();
      context.moveTo(node.x - 22, node.y + 8);
      context.lineTo(node.x - 14, node.y - 16);
      context.lineTo(node.x + 10, node.y - 20);
      context.lineTo(node.x + 22, node.y + 8);
      context.closePath();
      context.fill();
      context.fillStyle = '#b9b9c2';
      context.beginPath();
      context.moveTo(node.x - 12, node.y - 12);
      context.lineTo(node.x + 8, node.y - 17);
      context.lineTo(node.x + 14, node.y - 4);
      context.lineTo(node.x - 6, node.y - 2);
      context.closePath();
      context.fill();
    } else if (node.kind === 'berry') {
      context.fillStyle = '#3e6b2a';
      circle(node.x, node.y - 4, 20, '#3e6b2a');
      circle(node.x - 12, node.y + 6, 13, '#356024');
      circle(node.x + 12, node.y + 6, 13, '#356024');
      for (let index = 0; index < 5; index += 1) {
        const angle = index * 1.26 + node.wobble;
        circle(node.x + Math.cos(angle) * 13, node.y - 4 + Math.sin(angle) * 9, 4.5, '#e85a7a');
      }
    } else if (node.kind === 'herb') {
      context.strokeStyle = '#7fc46a';
      context.lineWidth = 3;
      for (let index = -1; index <= 1; index += 1) {
        context.beginPath();
        context.moveTo(node.x + index * 9, node.y + 8);
        context.quadraticCurveTo(node.x + index * 12 + sway, node.y - 8, node.x + index * 14 + sway, node.y - 18);
        context.stroke();
      }
      circle(node.x, node.y - 20, 4, '#c9f2a8');
    } else if (node.kind === 'bramble') {
      context.strokeStyle = '#5a3a5e';
      context.lineWidth = 4;
      for (let index = 0; index < 5; index += 1) {
        const angle = index * 1.26;
        context.beginPath();
        context.moveTo(node.x, node.y);
        context.quadraticCurveTo(node.x + Math.cos(angle) * 16, node.y + Math.sin(angle) * 16 - 8, node.x + Math.cos(angle) * 26, node.y + Math.sin(angle) * 20);
        context.stroke();
      }
      for (let index = 0; index < 4; index += 1) {
        const angle = index * 1.57 + 0.4;
        circle(node.x + Math.cos(angle) * 18, node.y + Math.sin(angle) * 12, 2.5, '#c9a0d8');
      }
    }
    // A node that has been partly worked shows it: fewer berries, a leaning trunk.
    if (node.hp < node.maxHp) {
      context.strokeStyle = 'rgba(255,255,255,0.5)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(node.x, node.y - 30, 12, 0, Math.PI * 2 * (node.hp / node.maxHp));
      context.stroke();
    }
  }

  function drawCampfire(fire, time) {
    const flicker = Math.sin(time * 9 + fire.flame) * 3 + Math.sin(time * 23 + fire.flame * 2) * 1.5;
    // Warm light pool on the ground: the fire's safe circle, readable at a glance.
    const glow = context.createRadialGradient(fire.x, fire.y, 10, fire.x, fire.y, CAMPFIRE.lightRadius);
    glow.addColorStop(0, 'rgba(255, 170, 60, 0.45)');
    glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(fire.x, fire.y, CAMPFIRE.lightRadius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#6b6b72';
    circle(fire.x - 16, fire.y + 10, 9, '#6b6b72');
    circle(fire.x + 16, fire.y + 10, 9, '#6b6b72');
    circle(fire.x, fire.y + 14, 9, '#7d7d86');
    context.fillStyle = '#5a3a22';
    context.fillRect(fire.x - 18, fire.y + 2, 36, 6);
    context.fillStyle = '#ff8c2e';
    context.beginPath();
    context.moveTo(fire.x - 12, fire.y + 4);
    context.quadraticCurveTo(fire.x - 6, fire.y - 22 - flicker, fire.x, fire.y - 30 - flicker);
    context.quadraticCurveTo(fire.x + 6, fire.y - 22 - flicker, fire.x + 12, fire.y + 4);
    context.closePath();
    context.fill();
    context.fillStyle = '#ffd94c';
    context.beginPath();
    context.moveTo(fire.x - 6, fire.y + 4);
    context.quadraticCurveTo(fire.x - 3, fire.y - 12 - flicker, fire.x, fire.y - 18 - flicker);
    context.quadraticCurveTo(fire.x + 3, fire.y - 12 - flicker, fire.x + 6, fire.y + 4);
    context.closePath();
    context.fill();
  }

  function drawPlayer(state, time) {
    const player = state.player;
    const bob = player.moving ? Math.sin(time * 10) * 2 : Math.sin(time * 2) * 1;
    // Lantern light: the player's own safe bubble, wider with a torch. Bright enough that
    // the keeper reads at thumbnail size, even at night.
    const lightRadius = player.hasTorch ? PLAYER.torchRadius : PLAYER.lanternRadius;
    const glow = context.createRadialGradient(player.x, player.y, 8, player.x, player.y, lightRadius);
    glow.addColorStop(0, 'rgba(255, 210, 110, 0.42)');
    glow.addColorStop(1, 'rgba(255, 210, 110, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(player.x, player.y, lightRadius, 0, Math.PI * 2);
    context.fill();
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(player.x, player.y + 16, 16, 5, 0, 0, Math.PI * 2);
    context.fill();
    // Blink while invulnerable after a hit.
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 10) % 2 === 0) return;
    // Cloak: a hooded keeper in ember orange, facing the aim.
    context.save();
    context.translate(player.x, player.y + bob);
    context.rotate(player.facing + Math.PI / 2);
    context.fillStyle = '#e86a1e';
    context.beginPath();
    context.moveTo(0, -18);
    context.quadraticCurveTo(14, -6, 12, 12);
    context.lineTo(-12, 12);
    context.quadraticCurveTo(-14, -6, 0, -18);
    context.closePath();
    context.fill();
    context.fillStyle = '#f5ead6';
    circle(0, -6, 6, '#f5ead6');
    context.fillStyle = '#2c1a3e';
    context.beginPath();
    context.moveTo(-8, -10);
    context.lineTo(0, -20);
    context.lineTo(8, -10);
    context.closePath();
    context.fill();
    context.restore();
    // Lantern swinging at the keeper's side.
    const lanternX = player.x + Math.cos(player.facing + 1.2) * 18;
    const lanternY = player.y + Math.sin(player.facing + 1.2) * 18 + bob;
    context.strokeStyle = '#3a2a1a';
    context.lineWidth = 2;
    context.strokeRect(lanternX - 4, lanternY - 6, 8, 12);
    circle(lanternX, lanternY, 4, '#ffd94c');
    // Spear, when crafted, rides over the shoulder.
    if (player.hasSpear) {
      context.strokeStyle = '#8d6b3a';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(player.x - Math.cos(player.facing) * 10, player.y - Math.sin(player.facing) * 10);
      context.lineTo(player.x + Math.cos(player.facing) * 26, player.y + Math.sin(player.facing) * 26);
      context.stroke();
      context.fillStyle = '#c9c9d2';
      context.beginPath();
      context.moveTo(player.x + Math.cos(player.facing) * 26, player.y + Math.sin(player.facing) * 26);
      context.lineTo(player.x + Math.cos(player.facing) * 34, player.y + Math.sin(player.facing) * 34);
      context.lineTo(player.x + Math.cos(player.facing) * 26 + 5, player.y + Math.sin(player.facing) * 26 + 5);
      context.closePath();
      context.fill();
    }
    // Torch flame in the off hand.
    if (player.hasTorch) {
      const tx = player.x + Math.cos(player.facing - 1.2) * 18;
      const ty = player.y + Math.sin(player.facing - 1.2) * 18 + bob;
      context.strokeStyle = '#5a3a22';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(tx, ty + 8);
      context.lineTo(tx, ty - 4);
      context.stroke();
      circle(tx, ty - 8, 5 + Math.sin(time * 12) * 1.5, '#ff8c2e');
      circle(tx, ty - 8, 2.5, '#ffd94c');
    }
    // The swing arc, while attacking: a bright crescent that reads instantly.
    if (player.swingTimer > 0) {
      const progress = 1 - player.swingTimer / 0.22;
      const angle = player.swingAngle - 1.1 + progress * 2.2;
      context.strokeStyle = 'rgba(255, 217, 76, 0.9)';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.attackRange, angle - 0.25, angle + 0.25);
      context.stroke();
    }
    // Gather progress ring over the node being worked.
    if (player.gatherTarget !== null && player.gatherTarget.active) {
      const node = player.gatherTarget;
      const progress = player.gatherTimer / PLAYER.gatherTime;
      context.strokeStyle = '#f2c94c';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(node.x, node.y - 34, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      context.stroke();
    }
  }

  function drawWolf(wolf, time) {
    // The patrol route: a dotted line from the wolf to its waypoint, so its next move is learnable.
    if (wolf.state === 'patrol') {
      context.strokeStyle = 'rgba(200, 200, 220, 0.35)';
      context.setLineDash([4, 8]);
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(wolf.x, wolf.y);
      context.lineTo(wolf.wx, wolf.wy);
      context.stroke();
      context.setLineDash([]);
      circle(wolf.wx, wolf.wy, 4, 'rgba(200, 200, 220, 0.5)');
    }
    const flash = wolf.flash > 0;
    const body = flash ? '#ffffff' : '#2a2a38';
    const eye = wolf.state === 'hunting' ? '#ff3b30' : wolf.state === 'suspicious' ? '#ffd94c' : '#9fb4d8';
    const run = wolf.state === 'hunting' ? Math.sin(time * 14) * 3 : 0;
    // Patrols face their waypoint; suspicious and hunting wolves face the keeper.
    const facing = wolf.state === 'patrol'
      ? Math.atan2(wolf.wy - wolf.y, wolf.wx - wolf.x)
      : Math.atan2(currentPlayer.y - wolf.y, currentPlayer.x - wolf.x);
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(wolf.x, wolf.y + 12, 15, 4, 0, 0, Math.PI * 2);
    context.fill();
    // Body, head, ears, tail: a low, long shadow-shape, unmistakably a wolf.
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(wolf.x, wolf.y + run, 18, 10, 0, 0, Math.PI * 2);
    context.fill();
    const hx = wolf.x + Math.cos(facing) * 18;
    const hy = wolf.y + run + Math.sin(facing) * 18;
    circle(hx, hy, 9, body);
    context.beginPath();
    context.moveTo(hx - 6, hy - 6);
    context.lineTo(hx - 8, hy - 14);
    context.lineTo(hx - 1, hy - 8);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(hx + 2, hy - 7);
    context.lineTo(hx + 6, hy - 14);
    context.lineTo(hx + 8, hy - 5);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(hx + 6, hy);
    context.lineTo(hx + 12, hy - 3);
    context.lineTo(hx + 12, hy + 3);
    context.closePath();
    context.fill();
    const tx = wolf.x - Math.cos(facing) * 20;
    const ty = wolf.y - Math.sin(facing) * 20;
    context.strokeStyle = body;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(tx, ty);
    context.quadraticCurveTo(tx - 8, ty - 8 + run, tx - 14, ty - 4);
    context.stroke();
    // Eyes glow with the mood: grey when calm, gold when suspicious, red when hunting.
    circle(hx + Math.cos(facing - 0.4) * 5, hy + Math.sin(facing - 0.4) * 5, 2.2, eye);
    circle(hx + Math.cos(facing + 0.4) * 5, hy + Math.sin(facing + 0.4) * 5, 2.2, eye);
    // The state marker: "?" while it decides, "!" when it commits. Readable from across the field.
    if (wolf.state === 'suspicious') text('?', wolf.x, wolf.y - 26, 24, '#ffd94c', 'center');
    else if (wolf.state === 'hunting') text('!', wolf.x, wolf.y - 26, 26, '#ff3b30', 'center');
    // Health pips when hurt.
    if (wolf.health < 40) {
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(wolf.x - 16, wolf.y - 20, 32, 4);
      context.fillStyle = '#ff5c4a';
      context.fillRect(wolf.x - 16, wolf.y - 20, 32 * clamp(wolf.health / 40, 0, 1), 4);
    }
  }

  // The player position, set by draw() before any creature is drawn.
  let currentPlayer = { x: 0, y: 0 };

  function drawWisp(wisp, time) {
    const bob = Math.sin(wisp.phase) * 6;
    const flash = wisp.flash > 0;
    const glow = context.createRadialGradient(wisp.x, wisp.y + bob, 2, wisp.x, wisp.y + bob, 30);
    glow.addColorStop(0, flash ? 'rgba(255,255,255,0.8)' : 'rgba(160, 120, 255, 0.55)');
    glow.addColorStop(1, 'rgba(160, 120, 255, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(wisp.x, wisp.y + bob, 30, 0, Math.PI * 2);
    context.fill();
    circle(wisp.x, wisp.y + bob, 9, flash ? '#ffffff' : '#b78cff');
    circle(wisp.x - 3, wisp.y + bob - 2, 2, '#1c0f28');
    circle(wisp.x + 3, wisp.y + bob - 2, 2, '#1c0f28');
  }

  function drawWarden(warden, time) {
    const flash = warden.flash > 0;
    const pulse = 1 + Math.sin(time * 3) * 0.06;
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(warden.x, warden.y + 28, 30, 8, 0, 0, Math.PI * 2);
    context.fill();
    const glow = context.createRadialGradient(warden.x, warden.y, 10, warden.x, warden.y, 110);
    glow.addColorStop(0, 'rgba(120, 40, 200, 0.30)');
    glow.addColorStop(1, 'rgba(120, 40, 200, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(warden.x, warden.y, 110, 0, Math.PI * 2);
    context.fill();
    // A tall horned shadow, twice the player's height, with a crown of embers.
    context.fillStyle = flash ? '#ffffff' : '#1a0f2e';
    context.beginPath();
    context.moveTo(warden.x - 22 * pulse, warden.y + 28);
    context.quadraticCurveTo(warden.x - 26 * pulse, warden.y - 30, warden.x, warden.y - 44 * pulse);
    context.quadraticCurveTo(warden.x + 26 * pulse, warden.y - 30, warden.x + 22 * pulse, warden.y + 28);
    context.closePath();
    context.fill();
    context.strokeStyle = flash ? '#ffffff' : '#1a0f2e';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(warden.x - 14, warden.y - 34);
    context.quadraticCurveTo(warden.x - 30, warden.y - 52, warden.x - 26, warden.y - 62);
    context.stroke();
    context.beginPath();
    context.moveTo(warden.x + 14, warden.y - 34);
    context.quadraticCurveTo(warden.x + 30, warden.y - 52, warden.x + 26, warden.y - 62);
    context.stroke();
    circle(warden.x - 7, warden.y - 22, 3.5, '#ff3b30');
    circle(warden.x + 7, warden.y - 22, 3.5, '#ff3b30');
    text('THE NIGHT WARDEN', warden.x, warden.y - 72, 16, '#ff8c9a', 'center');
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.fillRect(warden.x - 34, warden.y - 66, 68, 6);
    context.fillStyle = '#b78cff';
    context.fillRect(warden.x - 34, warden.y - 66, 68 * clamp(warden.health / 220, 0, 1), 6);
  }

  function drawHazards(state, time) {
    for (const hazard of state.hazards) {
      if (!hazard.active) continue;
      if (hazard.stage === 0) {
        // Telegraph: a pulsing red ring where the rock will land, with time to move.
        const pulse = 0.5 + 0.5 * Math.sin(time * 12);
        context.strokeStyle = `rgba(255, 60, 40, ${0.5 + pulse * 0.5})`;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(hazard.x, hazard.y, 44, 0, Math.PI * 2);
        context.stroke();
        text('!', hazard.x, hazard.y - 48, 24, '#ff3b30', 'center');
      } else {
        context.fillStyle = '#6b6b72';
        circle(hazard.x, hazard.y, 16, '#6b6b72');
      }
    }
  }

  /** Weather motes: ash, rain, snow or embers, drifting with the wind. */
  function drawWeather(state, time) {
    const realm = REALMS[Math.min(state.day - 1, REALMS.length - 1)];
    const count = 46;
    for (let index = 0; index < count; index += 1) {
      const seed = index * 37.7 + state.weatherSeed * 311;
      const speed = realm.weather === 'rain' ? 520 : 60;
      const y = (seed * 1.7 + time * speed) % (FIELD.height + 40) - 20;
      const x = (seed % FIELD.width + time * 24 + y * 0.12) % FIELD.width;
      if (realm.weather === 'rain') {
        context.strokeStyle = 'rgba(180, 200, 255, 0.35)';
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - 4, y + 14);
        context.stroke();
      } else if (realm.weather === 'snow') {
        circle(x, y, 2.5, 'rgba(255,255,255,0.75)');
      } else if (realm.weather === 'embers') {
        circle(x, y, 2, `rgba(255, ${120 + (index % 3) * 40}, 40, 0.8)`);
      } else {
        circle(x, y, 2, 'rgba(220, 200, 180, 0.5)');
      }
    }
  }

  /** Night darkness: a veil over the world, lifted around every light. The veil lives on its
   * own offscreen canvas: the light holes are punched out of the veil alone, never out of the
   * world beneath it. Kept light enough that the world still reads at thumbnail size — the
   * dark is a mood, not a blindfold. */
  const veilCanvas = document.createElement('canvas');
  veilCanvas.width = FIELD.width;
  veilCanvas.height = FIELD.height;
  const veil = veilCanvas.getContext('2d');

  function drawNightVeil(state) {
    if (!state.night) return;
    veil.setTransform(1, 0, 0, 1, 0, 0);
    veil.globalCompositeOperation = 'source-over';
    veil.clearRect(0, 0, FIELD.width, FIELD.height);
    veil.fillStyle = 'rgba(8, 8, 26, 0.38)';
    veil.fillRect(0, 0, FIELD.width, FIELD.height);
    veil.globalCompositeOperation = 'destination-out';
    const player = state.player;
    const lightRadius = player.hasTorch ? PLAYER.torchRadius : PLAYER.lanternRadius;
    const cut = (x, y, radius) => {
      const gradient = veil.createRadialGradient(x, y, radius * 0.2, x, y, radius);
      gradient.addColorStop(0, 'rgba(0,0,0,1)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      veil.fillStyle = gradient;
      veil.beginPath();
      veil.arc(x, y, radius, 0, Math.PI * 2);
      veil.fill();
    };
    cut(player.x, player.y, lightRadius + 140);
    for (const fire of state.campfires) {
      if (fire.active) cut(fire.x, fire.y, CAMPFIRE.lightRadius + 120);
    }
    context.drawImage(veilCanvas, 0, 0);
  }

  function drawBar(x, y, width, value, max, color, label) {
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.fillRect(x - 2, y - 2, width + 4, BAR.height + 4);
    context.fillStyle = '#2a2a33';
    context.fillRect(x, y, width, BAR.height);
    context.fillStyle = color;
    context.fillRect(x, y, width * clamp(value / max, 0, 1), BAR.height);
    text(`${label} ${Math.ceil(value)}`, x + 6, y + 14, 13, '#ffffff', 'left');
  }

  function drawHud(state, time) {
    const player = state.player;
    const realm = REALMS[Math.min(state.day - 1, REALMS.length - 1)];
    // Top bar: a dark strip so the HUD reads over any sky.
    context.fillStyle = 'rgba(10, 8, 18, 0.72)';
    context.fillRect(0, 0, FIELD.width, 64);
    text('EMBERFALL', 18, 26, 22, PALETTE.gold, 'left');
    text(`DAY ${state.day} · ${realm.name.toUpperCase()}`, 18, 48, 13, PALETTE.muted, 'left');
    // Day dial: a sun/moon arc showing how far the day has run, with dusk marked.
    const dialX = 330;
    const dialY = 32;
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 4;
    context.beginPath();
    context.arc(dialX, dialY, 18, Math.PI, 0);
    context.stroke();
    context.strokeStyle = '#ff8c2e';
    context.lineWidth = 4;
    context.beginPath();
    context.arc(dialX, dialY, 18, Math.PI, Math.PI + Math.PI * state.timeOfDay);
    context.stroke();
    const markerAngle = Math.PI + Math.PI * state.timeOfDay;
    circle(dialX + Math.cos(markerAngle) * 18, dialY + Math.sin(markerAngle) * 18, 5, state.night ? '#b78cff' : '#ffd94c');
    text(state.night ? 'NIGHT' : 'DAY', dialX, dialY + 34, 12, state.night ? '#b78cff' : '#ffd94c', 'center');
    // Health and hunger bars (plain text labels: canvas fonts have no emoji glyphs).
    drawBar(400, 12, BAR.width, player.health, PLAYER.maxHealth, PALETTE.health, 'HP');
    drawBar(400, 36, BAR.width, player.hunger, PLAYER.maxHunger, PALETTE.hunger, 'FOOD');
    // Inventory: four slots with counts, the small inventory the brief asks for.
    const slots = [
      { key: 'wood', label: 'WOOD', color: '#a8763e' },
      { key: 'stone', label: 'STONE', color: '#b9b9c2' },
      { key: 'berry', label: 'BERRY', color: '#e85a7a' },
      { key: 'herb', label: 'HERB', color: '#7fc46a' },
    ];
    let slotX = 660;
    for (const slot of slots) {
      context.fillStyle = 'rgba(0,0,0,0.55)';
      context.fillRect(slotX - 2, 10, 62, 44);
      context.fillStyle = slot.color;
      context.fillRect(slotX + 6, 18, 12, 12);
      text(String(state.inventory[slot.key]), slotX + 24, 30, 16, PALETTE.text, 'left');
      text(slot.label, slotX + 6, 48, 10, PALETTE.muted, 'left');
      slotX += 70;
    }
    // Objective and alert state, right side.
    const objective = state.night
      ? 'SURVIVE THE NIGHT — stay by the fire'
      : `GATHER before dusk · Day ${state.day} of 5`;
    text(objective, FIELD.width - 18, 26, 15, state.night ? '#ff8c9a' : PALETTE.text, 'right');
    const hunting = state.wolves.some((w) => w.active && w.state === 'hunting');
    const suspicious = state.wolves.some((w) => w.active && w.state === 'suspicious');
    const alert = state.warden.active ? '! THE WARDEN IS HERE' : hunting ? '! WOLF HUNTING YOU!' : suspicious ? '? A wolf has seen you…' : state.night ? 'Night — wolves hunt' : 'All calm';
    text(alert, FIELD.width - 18, 48, 13, state.warden.active || hunting ? '#ff5c4a' : suspicious ? '#ffd94c' : PALETTE.muted, 'right');
    // Score, bottom-right.
    text(`SCORE ${state.score}`, FIELD.width - 18, FIELD.height - 16, 16, PALETTE.gold, 'right');
    // Controls bar, bottom-left: every key a player needs, always visible.
    const controls = 'WASD move · MOUSE aim · CLICK swing · E gather · Q eat berry · 1 campfire · 2 torch · 3 spear · 4 stew · 5 bandage · P pause';
    context.fillStyle = 'rgba(10, 8, 18, 0.72)';
    context.fillRect(0, FIELD.height - 30, FIELD.width, 30);
    text(controls, 18, FIELD.height - 10, 13, PALETTE.muted, 'left');
    // Toast messages, above the bottom strip (when one is drawn) and the controls bar.
    context.textBaseline = 'alphabetic';
    for (let index = 0; index < state.messages.length; index += 1) {
      const msg = state.messages[index];
      const alpha = clamp(msg.ttl, 0, 1);
      text(msg.text, 18, FIELD.height - 92 - index * 22, 15, `rgba(245, 234, 214, ${alpha})`, 'left');
    }
  }

  /** The legend: what each thing in the world is, in one small panel. */
  function drawLegend(state) {
    const x = FIELD.width - 268;
    const y = 76;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, 250, 132);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(x, y, 250, 132);
    text('LEGEND', x + 12, y + 20, 13, PALETTE.gold, 'left');
    const rows = [
      ['#e86a1e', 'YOU — the Lantern-Keeper'],
      ['#2a2a38', 'WOLF — patrols, hunts at night'],
      ['#b78cff', 'WISP — bursts when close'],
      ['#ff8c2e', 'CAMPFIRE — light repels wolves'],
      ['#e85a7a', 'BERRY — eat it (Q)'],
    ];
    for (let index = 0; index < rows.length; index += 1) {
      const [color, label] = rows[index];
      circle(x + 18, y + 36 + index * 19, 5, color);
      text(label, x + 30, y + 40 + index * 19, 12, PALETTE.text, 'left');
    }
  }

  /** On-image callout labels for a screenshot: a label with a leader line to a point. */
  function drawCallouts(callouts) {
    if (!callouts) return;
    for (const callout of callouts) {
      context.font = `bold 13px ${FONT}`;
      const labelWidth = context.measureText(callout.text).width + 16;
      const labelX = clamp(callout.lx, 8, FIELD.width - labelWidth - 8);
      const labelY = clamp(callout.ly, 70, FIELD.height - 60);
      context.strokeStyle = 'rgba(242, 201, 76, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(labelX + labelWidth / 2, labelY + 20);
      context.lineTo(callout.x, callout.y);
      context.stroke();
      circle(callout.x, callout.y, 4, '#f2c94c');
      context.fillStyle = 'rgba(10, 8, 18, 0.88)';
      context.fillRect(labelX, labelY, labelWidth, 22);
      context.strokeStyle = '#f2c94c';
      context.strokeRect(labelX, labelY, labelWidth, 22);
      context.fillStyle = '#f5ead6';
      context.textAlign = 'left';
      context.textBaseline = 'middle';
      context.fillText(callout.text, labelX + 8, labelY + 12);
      context.textBaseline = 'alphabetic';
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(12, 9, 20, 0.92)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = accent ?? PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 44, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'Gather by day. Survive the night. Drive off the Warden.',
    '5 realms · 9 dangers · 3 modes · craft, cook, build, endure',
    'WASD move · mouse aim · click swing · E gather · Q eat',
    '1 campfire · 2 torch · 3 spear · 4 stew · 5 bandage',
    '',
  ];

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time, options) {
    currentPlayer = state.player;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state, time);
    drawGround(state);
    for (const node of state.nodes) if (node.active) drawNode(node, time);
    for (const fire of state.campfires) if (fire.active) drawCampfire(fire, time);
    for (const wolf of state.wolves) if (wolf.active) drawWolf(wolf, time);
    for (const wisp of state.wisps) if (wisp.active) drawWisp(wisp, time);
    if (state.warden.active) drawWarden(state.warden, time);
    drawHazards(state, time);
    drawPlayer(state, time);
    drawWeather(state, time);
    drawNightVeil(state);
    drawCallouts(options?.callouts);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = `Best score ${best}`;
      drawPanel('EMBERFALL', TITLE_LINES, 'Press Space or click — choose a mode with 1 / 2 / 3');
      return;
    }
    drawHud(state, time);
    drawLegend(state);
    if (options?.strip) {
      context.fillStyle = 'rgba(10, 8, 18, 0.85)';
      context.fillRect(0, FIELD.height - 62, FIELD.width, 32);
      text(options.strip, FIELD.width / 2, FIELD.height - 40, 15, '#ffd94c', 'center');
    }
    if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The Vale waits for you.'], 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      drawPanel('The Vale claims you', [`Day ${state.day} · Score ${state.score}`, `Best ${best}`, 'The lantern goes out — but the Vale remembers.'], 'Press Space or click to try again', '#ff5c4a');
    } else if (screen === SCREEN_WIN) {
      drawPanel('DAWN OF DAY 6', ['You survived all five nights of the Ashen Vale.', `Score ${state.score} · Best ${best}`, 'The Warden is gone. Endless mode awaits, if you dare.'], 'Press Space for Endless mode', PALETTE.good);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
