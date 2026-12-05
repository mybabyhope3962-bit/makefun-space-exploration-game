// Generated sound only: every blip is synthesised with WebAudio,
// so the game ships no audio files and loads nothing.

let context = null;
let master = null;
let muted = false;

function ensureContext() {
  if (context) {
    if (context.state === "suspended") context.resume();
    return context;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  context = new AudioCtor();
  master = context.createGain();
  master.gain.value = 0.32;
  master.connect(context.destination);
  return context;
}

export function unlockAudio() {
  ensureContext();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.32;
  return muted;
}

function tone(freqFrom, freqTo, seconds, type, volume, delay = 0) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

export const sfx = {
  scanTick(progress) {
    tone(620 + progress * 520, 700 + progress * 560, 0.09, "sine", 0.10);
  },
  discovered() {
    tone(523, 523, 0.16, "triangle", 0.20);
    tone(784, 784, 0.20, "triangle", 0.20, 0.11);
    tone(1046, 1318, 0.34, "sine", 0.22, 0.22);
  },
  docked() {
    tone(392, 392, 0.18, "triangle", 0.18);
    tone(587, 587, 0.26, "triangle", 0.18, 0.14);
  },
  denied() {
    tone(220, 160, 0.22, "square", 0.07);
  },
  hurt() {
    tone(140, 60, 0.28, "sawtooth", 0.16);
  },
  target() {
    tone(880, 1174, 0.10, "sine", 0.12);
  },
  upgrade() {
    tone(659, 659, 0.14, "triangle", 0.18);
    tone(880, 880, 0.14, "triangle", 0.18, 0.10);
    tone(1318, 1568, 0.30, "sine", 0.20, 0.20);
  },
  warning() {
    tone(440, 440, 0.14, "square", 0.06);
    tone(440, 440, 0.14, "square", 0.06, 0.20);
  },
  win() {
    [523, 659, 784, 1046].forEach((freq, i) => tone(freq, freq, 0.4, "triangle", 0.2, i * 0.16));
  },
  lose() {
    [392, 330, 262, 196].forEach((freq, i) => tone(freq, freq * 0.94, 0.42, "triangle", 0.18, i * 0.2));
  },
};
