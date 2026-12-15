/**
 * Built-in soundtrack: a slow, melancholic piano/synth bed with rain and
 * city air. Synthesized sample by sample, then written as a 16 bit WAV.
 * No external audio service or API key is used.
 */

export type SoundtrackOptions = {
  durationSec: number;
  bpm?: number;
  /** Scene cut times in seconds: a soft swell lands on each cut. */
  cuts?: number[];
  rain?: number;
  seed?: number;
};

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A_MINOR = [220.0, 261.63, 329.63, 440.0];
const F_MAJOR = [174.61, 220.0, 261.63, 349.23];
const C_MAJOR = [130.81, 196.0, 261.63, 329.63];
const G_MAJOR = [196.0, 246.94, 293.66, 392.0];
const PROGRESSION = [A_MINOR, F_MAJOR, C_MAJOR, G_MAJOR];

export function buildSoundtrack(opts: SoundtrackOptions): Buffer {
  const sr = 44100;
  const dur = Math.max(4, Math.min(900, opts.durationSec));
  const total = Math.floor(dur * sr);
  const buf = new Float32Array(total);
  const rnd = mulberry(opts.seed ?? 17);
  const bpm = opts.bpm ?? 62;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const rain = opts.rain ?? 0.6;

  // Soft piano voice: a few harmonics with a fast attack and long tail.
  const addNote = (startSec: number, freq: number, gain: number, decay = 2.4) => {
    const s0 = Math.floor(startSec * sr);
    const len = Math.min(total - s0, Math.floor((decay * 2.6) * sr));
    if (s0 < 0 || len <= 0) return;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.012) * Math.exp(-t / decay);
      if (env < 0.0004) continue;
      const ph = 2 * Math.PI * freq * t;
      const v =
        Math.sin(ph) * 0.7 +
        Math.sin(ph * 2 + 0.4) * 0.22 * Math.exp(-t / (decay * 0.5)) +
        Math.sin(ph * 3.01) * 0.09 * Math.exp(-t / (decay * 0.3)) +
        Math.sin(ph * 4.02) * 0.04;
      buf[s0 + i] += v * env * gain;
    }
  };

  const addPad = (startSec: number, freqs: number[], length: number, gain: number) => {
    const s0 = Math.floor(startSec * sr);
    const len = Math.min(total - s0, Math.floor(length * sr));
    if (len <= 0 || s0 < 0) return;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.6) * Math.min(1, (len - i) / sr / 0.8);
      let v = 0;
      for (let k = 0; k < freqs.length; k++) {
        const f = freqs[k] * (k === 0 ? 0.5 : 1);
        v += Math.sin(2 * Math.PI * f * t + k) * 0.16;
        v += Math.sin(2 * Math.PI * f * 1.004 * t) * 0.1;
      }
      buf[s0 + i] += v * env * gain;
    }
  };

  const bars = Math.ceil(dur / bar) + 1;
  for (let b = 0; b < bars; b++) {
    const chord = PROGRESSION[b % PROGRESSION.length];
    const start = b * bar;
    if (start > dur) break;
    // arpeggio, eighths, sparse at the top
    const pattern = [0, 2, 1, 3, 2, 1, 3, 0];
    for (let step = 0; step < 8; step++) {
      if (step === 6 && b % 2 === 0) continue;
      const note = chord[pattern[step]] * (step >= 4 ? 2 : 1);
      addNote(start + step * (beat / 2), note, 0.12 + (step === 0 ? 0.05 : 0), step === 0 ? 3.2 : 1.7);
    }
    addPad(start, chord, bar * 1.05, 0.5);
    // low root every other bar
    if (b % 2 === 0) addNote(start, chord[0] / 2, 0.16, 3.6);
  }

  // rain / city air
  let lp = 0;
  let lp2 = 0;
  const rainGain = Math.min(1, rain) * 0.028;
  for (let i = 0; i < total; i++) {
    const n = (rnd() * 2 - 1) * rainGain;
    lp += (n - lp) * 0.16;
    lp2 += (lp - lp2) * 0.06;
    const t = i / sr;
    buf[i] += lp2 * Math.min(1, t / 1.5);
  }

  // soft swell on each scene cut
  for (const cut of opts.cuts ?? []) {
    const s0 = Math.floor((cut - 0.55) * sr);
    const len = Math.floor(0.9 * sr);
    for (let i = 0; i < len; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= total) continue;
      const k = i / len;
      const env = Math.sin(k * Math.PI) ** 2;
      const n = (rnd() * 2 - 1) * 0.05 * env;
      lp += (n - lp) * 0.35;
      buf[idx] += lp * 0.35 + Math.sin(2 * Math.PI * 62 * (idx / sr)) * 0.03 * env;
    }
  }

  // simple reverb: four feedback delays
  const taps = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => Math.floor(s * sr));
  const wet = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    let v = buf[i];
    for (const tap of taps) {
      if (i >= tap) v += wet[i - tap] * 0.42;
    }
    wet[i] = v;
  }
  for (let i = 0; i < total; i++) buf[i] = buf[i] * 0.72 + wet[i] * 0.24;

  // fades and soft clip
  const fadeIn = Math.floor(0.9 * sr);
  const fadeOut = Math.floor(1.6 * sr);
  for (let i = 0; i < total; i++) {
    let v = buf[i];
    if (i < fadeIn) v *= i / fadeIn;
    if (i > total - fadeOut) v *= Math.max(0, (total - i) / fadeOut);
    buf[i] = Math.tanh(v * 1.5) * 0.82;
  }

  // WAV header, 16 bit mono
  const bytes = Buffer.alloc(44 + total * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(36 + total * 2, 4);
  bytes.write("WAVE", 8);
  bytes.write("fmt ", 12);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sr, 24);
  bytes.writeUInt32LE(sr * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) {
    const s = Math.max(-1, Math.min(1, buf[i]));
    bytes.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return bytes;
}
