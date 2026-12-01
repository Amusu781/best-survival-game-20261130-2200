// Keyboard and pointer input. Held keys steer; one-shot presses (gather, attack, craft, eat,
// start, pause) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. The mouse aims the torch-spear swing.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_GATHER = 4;
export const ACTION_ATTACK = 8;
export const ACTION_EAT = 16;
export const ACTION_CRAFT_FIRE = 32;
export const ACTION_CRAFT_TORCH = 64;
export const ACTION_CRAFT_SPEAR = 128;
export const ACTION_CRAFT_STEW = 256;
export const ACTION_CRAFT_BANDAGE = 512;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const GATHER = new Set(['KeyE']);
const EAT = new Set(['KeyQ']);
const CRAFT = { Digit1: ACTION_CRAFT_FIRE, Digit2: ACTION_CRAFT_TORCH, Digit3: ACTION_CRAFT_SPEAR, Digit4: ACTION_CRAFT_STEW, Digit5: ACTION_CRAFT_BANDAGE };

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  // Mouse position in canvas pixels, for aiming; updated on every move over the canvas.
  const mouse = { x: 0, y: 0, inside: false };

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (GATHER.has(event.code)) {
      if (!event.repeat) actions |= ACTION_GATHER;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (CRAFT[event.code]) {
      if (!event.repeat) actions |= CRAFT[event.code];
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });
  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inside = true;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inside = true;
    if (event.button === 0) actions |= ACTION_ATTACK;
  });
  target.addEventListener('pointerleave', () => {
    mouse.inside = false;
  });

  return {
    /** Normalised steering vector {x, y} from the held movement keys. */
    moveVector() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const length = Math.hypot(x, y);
      return { x: x / length, y: y / length };
    },
    mouse,
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
