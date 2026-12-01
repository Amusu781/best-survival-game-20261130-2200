// Sound, synthesized live with WebAudio: no audio files, nothing fetched. Every sound is a
// short oscillator or filtered-noise gesture. The context is created on the first user gesture,
// so browsers never block it; if audio is unavailable the game stays silent and keeps playing.

let context = null;
let master = null;

function ensureContext() {
  if (context !== null) return context;
  try {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0.25;
    master.connect(context.destination);
  } catch {
    context = null;
  }
  return context;
}

/** Resume the context from a user gesture (click or key press). */
export function unlockAudio() {
  const ctx = ensureContext();
  if (ctx !== null && ctx.state === 'suspended') void ctx.resume();
}

function tone(frequency, duration, type, volume, slideTo) {
  const ctx = ensureContext();
  if (ctx === null || master === null) return;
  const now = ctx.currentTime;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

function noise(duration, filterFrequency, volume) {
  const ctx = ensureContext();
  if (ctx === null || master === null) return;
  const now = ctx.currentTime;
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFrequency;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start(now);
}

export const SOUNDS = {
  gather: 'gather', chop: 'chop', craft: 'craft', eat: 'eat', hit: 'hit', hurt: 'hurt',
  wolf: 'wolf', wisp: 'wisp', night: 'night', dawn: 'dawn', warden: 'warden', win: 'win', over: 'over',
};

/** Play one named sound effect. Unknown names are ignored. */
export function playSound(name) {
  if (ensureContext() === null) return;
  switch (name) {
    case SOUNDS.gather:
      tone(660, 0.12, 'sine', 0.5, 990);
      break;
    case SOUNDS.chop:
      noise(0.09, 900, 0.6);
      tone(140, 0.08, 'triangle', 0.5, 90);
      break;
    case SOUNDS.craft:
      tone(523, 0.12, 'triangle', 0.45);
      setTimeout(() => tone(784, 0.18, 'triangle', 0.45), 90);
      break;
    case SOUNDS.eat:
      tone(440, 0.1, 'sine', 0.4, 660);
      setTimeout(() => tone(550, 0.1, 'sine', 0.35, 700), 80);
      break;
    case SOUNDS.hit:
      noise(0.12, 1400, 0.5);
      tone(220, 0.1, 'square', 0.25, 110);
      break;
    case SOUNDS.hurt:
      tone(180, 0.25, 'sawtooth', 0.4, 70);
      break;
    case SOUNDS.wolf:
      // A rising howl: a slow slide up, held, then falling away.
      tone(320, 1.1, 'sine', 0.35, 620);
      setTimeout(() => tone(620, 0.7, 'sine', 0.25, 380), 500);
      break;
    case SOUNDS.wisp:
      tone(1180, 0.2, 'sine', 0.35, 240);
      break;
    case SOUNDS.night:
      tone(196, 0.6, 'triangle', 0.4, 185);
      setTimeout(() => tone(147, 0.9, 'triangle', 0.35), 200);
      break;
    case SOUNDS.dawn:
      tone(392, 0.3, 'triangle', 0.4);
      setTimeout(() => tone(523, 0.3, 'triangle', 0.4), 150);
      setTimeout(() => tone(659, 0.5, 'triangle', 0.4), 300);
      break;
    case SOUNDS.warden:
      tone(98, 0.9, 'sawtooth', 0.35, 65);
      tone(147, 0.9, 'sawtooth', 0.2, 98);
      break;
    case SOUNDS.win:
      [523, 659, 784, 1046].forEach((frequency, index) => {
        setTimeout(() => tone(frequency, 0.4, 'triangle', 0.4), index * 140);
      });
      break;
    case SOUNDS.over:
      [392, 330, 262, 196].forEach((frequency, index) => {
        setTimeout(() => tone(frequency, 0.5, 'triangle', 0.35), index * 180);
      });
      break;
    default:
      break;
  }
}
