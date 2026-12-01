/*
 * The Ularn 3D soundtrack: a small symphonic orchestra synthesized live with
 * Web Audio and a score that follows the expedition. Nothing is recorded or
 * downloaded, so it works offline and in the desktop app.
 *
 *   Town     — a wistful pastoral in D, 3/4: harp, strings, flute, soft choir.
 *   Caves    — slow and mysterious in D minor: drones, cold air, celesta
 *              glints, an English horn lament. Deeper floors play slower and
 *              darker, adding choir, timpani and low horns.
 *   Volcano  — menace in C minor: string ostinato, taiko, horn calls, choir.
 *   Danger   — a tremolo cluster and a heartbeat rise when a creature is near.
 *   Shops    — the music ducks while a panel is open.
 *   Death    — a short lament, then silence.
 *
 * Pieces are written as sections of chords with composed melodies, played in
 * a long cycle with seeded variation (ornaments, voicings, sparse figures) so
 * long sessions don't loop audibly. A look-ahead scheduler queues one bar at a
 * time; the music runs on the audio thread and never touches the frame loop.
 */

const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const accidental = (s) => (s === "#" ? 1 : s === "b" ? -1 : 0);

/* "F#5" → 78 (MIDI). */
export function midi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Unknown note ${name}`);
  return 12 * (Number(m[3]) + 1) + NOTE_PC[m[1]] + accidental(m[2]);
}
export const hz = (note) => 440 * 2 ** ((note - 69) / 12);
const pitchClass = (name) => (NOTE_PC[name[0]] + accidental(name[1] || "") + 12) % 12;

const QUALITY = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  7: [0, 4, 7, 10],
  "7b9": [0, 4, 7, 10, 13],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  "maj7#11": [0, 4, 7, 11, 18],
  dim: [0, 3, 6],
};

/* "Ebmaj7#11", "D/F#" → { root, pcs, bass } as pitch classes. */
export function chord(symbol) {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(symbol);
  if (!m || !(m[2] in QUALITY)) throw new Error(`Unknown chord ${symbol}`);
  const root = pitchClass(m[1]);
  return {
    symbol,
    root,
    pcs: [...new Set(QUALITY[m[2]].map((i) => (root + i) % 12))],
    bass: m[3] ? pitchClass(m[3]) : root,
  };
}
/* Lowest note at or above `lo` with pitch class `pc`. */
export const above = (pc, lo) => lo + ((((pc - lo) % 12) + 12) % 12);
/* One note per chord tone, closely spaced from `lo` (dropped if above `hi`). */
export function voicing(c, lo, hi) {
  return c.pcs.map((pc) => above(pc, lo)).filter((n) => n <= hi).sort((a, b) => a - b);
}
/* Ascending chord tones from `lo`, `count` of them (harp arpeggios). */
export function arpeggio(c, lo, count) {
  const notes = [];
  for (let n = lo; notes.length < count && n < lo + 48; n++)
    if (c.pcs.includes(((n % 12) + 12) % 12)) notes.push(n);
  return notes;
}

/* Small seeded generator, so previews and tests are repeatable. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────────────────────────── The score ───────────────────────────── */

// Each tune is a list of bars; each bar a list of [note, beats] ("r" = rest).
const TOWN_TUNE_A = [
  [["F#5", 1], ["E5", 1], ["D5", 1]],
  [["A4", 3]],
  [["B4", 1], ["D5", 1], ["G5", 1]],
  [["E5", 2], ["D5", 1]],
  [["F#5", 1], ["A5", 1], ["F#5", 1]],
  [["G5", 1.5], ["F#5", 0.5], ["E5", 1]],
  [["D5", 1], ["B4", 1], ["E5", 1]],
  [["C#5", 2], ["A4", 1]],
];
const TOWN_TUNE_B = [
  [["D5", 1], ["C#5", 1], ["B4", 1]],
  [["G5", 2], ["F#5", 1]],
  [["F#5", 1], ["E5", 1], ["D5", 1]],
  [["E5", 3]],
  [["D5", 1], ["C#5", 1], ["B4", 1]],
  [["G5", 2], ["E5", 1]],
  [["D5", 1], ["B4", 1], ["D5", 1]],
  [["C#5", 1.5], ["B4", 0.5], ["A4", 1]],
];
const CAVE_MOTIF = [
  [["D5", 1], ["A4", 1], ["F5", 2]],
  [["E5", 1.5], ["D5", 0.5], ["C5", 1], ["D5", 1]],
  [["A5", 3], ["r", 1]],
  [["r", 4]],
];
const CAVE_LAMENT = [
  [["A4", 2], ["Bb4", 1], ["A4", 1]],
  [["Bb4", 2], ["A4", 2]],
  [["F4", 2], ["E4", 2]],
  [["D4", 4]],
  [["F4", 2], ["G4", 1], ["A4", 1]],
  [["Bb4", 3], ["A4", 1]],
  [["F4", 1.5], ["E4", 0.5], ["D4", 2]],
  [["r", 4]],
];
const HORN_CALL = [
  [["C3", 2], ["Eb3", 1], ["G3", 1]],
  [["Ab3", 3], ["G3", 1]],
  [["F3", 2], ["Eb3", 2]],
  [["C3", 4]],
  [["F3", 2], ["Ab3", 2]],
  [["Db4", 3], ["C4", 1]],
  [["B3", 2], ["Ab3", 2]],
  [["G3", 4]],
];
const LAMENT_TUNE = [
  [["A4", 2], ["G4", 1], ["F4", 1]],
  [["F4", 2], ["D4", 2]],
  [["E4", 2], ["D4", 2]],
  [["D4", 2], ["E4", 2]],
  [["C#4", 4]],
];

export const SCORE = {
  town: {
    meter: 3,
    sections: {
      dawn: ["Dadd9", "Gadd9/D", "Dadd9", "Asus4/D"],
      A: ["D", "Bm7", "Gadd9", "Asus4", "D/F#", "G", "Em7", "A"],
      B: ["Bm", "G", "D", "A", "Bm", "Em7", "G", "A"],
      interlude: ["Gadd9", "D/F#", "Em7", "Asus4"],
      reprise: ["D", "Bm7", "Gadd9", "Asus4", "D/F#", "G", "Em7", "A"],
    },
    plan: ["dawn", "A", "B", "interlude", "reprise", "dawn", "B", "A", "interlude"],
    tunes: { A: TOWN_TUNE_A, B: TOWN_TUNE_B, reprise: TOWN_TUNE_A },
  },
  cave: {
    meter: 4,
    sections: {
      still: ["Dm", "Dm", "Dm", "Dm"],
      hollow: ["Dmadd9", "Dmadd9", "Bbmaj7", "Bbmaj7", "Gm6", "Gm6", "Asus4", "A"],
      deeper: ["Dm", "Ebmaj7#11", "Dm", "Dm", "Bbmaj7", "A7b9", "Dm", "Dm"],
    },
    plan: ["still", "hollow", "still", "deeper", "hollow", "still", "deeper"],
    tunes: { hollow: CAVE_MOTIF, deeper: CAVE_LAMENT },
  },
  volcano: {
    meter: 4,
    sections: {
      ash: ["Cm", "Cm"],
      smoulder: ["Cm", "Cm", "Db", "Cm"],
      fire: ["Cm", "Cm", "Ab", "Ab", "Db", "Db", "G7b9", "G7b9"],
    },
    plan: ["smoulder", "fire", "smoulder", "fire", "ash"],
    tunes: { fire: HORN_CALL },
  },
  lament: {
    meter: 4,
    sections: { end: ["Dm", "Bbmaj7", "Gm6", "Asus4", "A"] },
    plan: ["end"],
    tunes: { end: LAMENT_TUNE },
  },
};

/* ──────────────────────────── The orchestra ──────────────────────────── */

const FORMANTS = {
  oo: [[300, 1, 7], [870, 0.35, 9], [2240, 0.06, 12]],
  ah: [[730, 1, 6], [1090, 0.5, 8], [2440, 0.12, 12]],
  mm: [[250, 1, 5], [900, 0.08, 8]],
};

class Orchestra {
  constructor(music) {
    this.music = music;
    this.ctx = music.ctx;
  }
  get rand() {
    return this.music.rand;
  }
  /* Start every source together, stop them together, then release the graph. */
  play(sources, nodes, t, stop, links = []) {
    const music = this.music;
    music.voices++;
    for (const s of sources) {
      s.start(t);
      s.stop(stop);
    }
    sources[0].onended = () => {
      for (const [from, to] of links)
        try {
          from.disconnect(to);
        } catch {}
      for (const node of [...sources, ...nodes])
        try {
          node.disconnect();
        } catch {}
      sources[0].onended = null;
      music.voices--;
    };
  }
  /* Attack to `peak`, hold until `end`, release. Returns when sound is gone. */
  envelope(gain, t, attack, peak, end, release) {
    const g = gain.gain;
    const hold = Math.max(end, t + attack);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(peak, t + attack);
    g.setValueAtTime(peak, hold);
    g.setTargetAtTime(0, hold, release / 4);
    return hold + release * 1.3;
  }
  pan(node, value, nodes) {
    if (!value || !this.ctx.createStereoPanner) return node;
    const p = this.ctx.createStereoPanner();
    p.pan.value = value;
    node.connect(p);
    nodes.push(p);
    return p;
  }
  osc(type, frequency, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = frequency;
    o.detune.value = detune;
    return o;
  }
  /* Bowed strings: detuned saws through a lowpass that opens with the bow. */
  strings(out, note, t, dur, vel, o = {}) {
    const { attack = 0.8, release = 1.6, bright = 1, voices = 2, detune = 9, tremolo = 0, vibrato, pan = 0 } = o;
    const ctx = this.ctx, f = hz(note);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.5;
    const top = Math.min(9000, (700 + f * 2.4) * bright);
    lp.frequency.setValueAtTime(top * 0.35, t);
    lp.frequency.linearRampToValueAtTime(top, t + attack * 1.2 + 0.01);
    lp.frequency.setTargetAtTime(top * 0.5, t + Math.max(dur, attack), release / 3);
    const g = ctx.createGain();
    const stop = this.envelope(g, t, attack, (vel * 0.05) / Math.sqrt(voices), t + dur, release);
    const sources = [], nodes = [lp, g], links = [];
    for (let i = 0; i < voices; i++) {
      const s = this.osc("sawtooth", f, (i - (voices - 1) / 2) * detune + (this.rand() - 0.5) * 5);
      s.connect(lp);
      sources.push(s);
      if (vibrato) {
        vibrato.connect(s.detune);
        links.push([vibrato, s.detune]);
      }
    }
    let last = lp;
    if (tremolo) {
      const shaker = ctx.createGain(), depth = ctx.createGain(), lfo = this.osc("sine", tremolo);
      shaker.gain.value = 0.55;
      depth.gain.value = 0.45;
      lfo.connect(depth).connect(shaker.gain);
      lp.connect(shaker);
      last = shaker;
      sources.push(lfo);
      nodes.push(shaker, depth);
    }
    last.connect(g);
    this.pan(g, pan, nodes).connect(out);
    this.play(sources, nodes, t, stop, links);
  }
  /* Wordless choir: two saws through vowel formants. */
  choir(out, note, t, dur, vel, o = {}) {
    const { vowel = "oo", attack = 1.4, release = 2.2, vibrato, pan = 0 } = o;
    const ctx = this.ctx, f = hz(note);
    const g = ctx.createGain(), mix = ctx.createGain();
    const stop = this.envelope(g, t, attack, vel * 0.16, t + dur, release);
    const sources = [], nodes = [g, mix], links = [];
    for (const d of [-7, 6]) {
      const s = this.osc("sawtooth", f, d);
      s.connect(mix);
      sources.push(s);
      if (vibrato) {
        vibrato.connect(s.detune);
        links.push([vibrato, s.detune]);
      }
    }
    for (const [freq, amp, q] of FORMANTS[vowel]) {
      const bp = ctx.createBiquadFilter(), a = ctx.createGain();
      bp.type = "bandpass";
      bp.frequency.value = freq;
      bp.Q.value = q;
      a.gain.value = amp * 2.4;
      mix.connect(bp).connect(a).connect(g);
      nodes.push(bp, a);
    }
    this.pan(g, pan, nodes).connect(out);
    this.play(sources, nodes, t, stop, links);
  }
  /* Concert harp: a plucked triangle with a quick bright overtone. */
  harp(out, note, t, vel, o = {}) {
    const ctx = this.ctx, f = hz(note);
    const decay = o.decay ?? Math.max(0.8, 3.6 - (note - 40) * 0.06);
    const g = ctx.createGain(), bright = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3600;
    const body = this.osc("triangle", f), over = this.osc("sine", f * 2);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.1, t + 0.005);
    g.gain.setTargetAtTime(0, t + 0.005, decay / 4.5);
    bright.gain.setValueAtTime(0, t);
    bright.gain.linearRampToValueAtTime(vel * 0.035, t + 0.004);
    bright.gain.setTargetAtTime(0, t + 0.004, decay / 12);
    body.connect(g);
    over.connect(bright).connect(g);
    g.connect(lp);
    const nodes = [g, bright, lp];
    this.pan(lp, o.pan || 0, nodes).connect(out);
    this.play([body, over], nodes, t, t + decay);
  }
  /* Celesta (and, with `bell`, a darker glass bell): sines with fading partials. */
  celesta(out, note, t, vel, o = {}) {
    const ctx = this.ctx, f = hz(note);
    const decay = o.decay ?? 2.6;
    const partials = o.bell
      ? [[1, 1, 1], [2.76, 0.42, 0.6], [5.4, 0.2, 0.35], [8.93, 0.1, 0.2]]
      : [[1, 1, 1], [2, 0.3, 0.45], [3, 0.1, 0.3], [4.02, 0.05, 0.2]];
    const mix = ctx.createGain();
    const sources = [], nodes = [mix];
    for (const [ratio, amp, life] of partials) {
      if (f * ratio > 16000) continue;
      const s = this.osc("sine", f * ratio), g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * 0.07 * amp, t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.003, (decay * life) / 4);
      s.connect(g).connect(mix);
      sources.push(s);
      nodes.push(g);
    }
    this.pan(mix, o.pan || 0, nodes).connect(out);
    this.play(sources, nodes, t, t + decay);
  }
  /* Flute: a nearly pure tone, a breath of noise, vibrato that blooms. */
  flute(out, note, t, dur, vel, o = {}) {
    const ctx = this.ctx, f = hz(note);
    const g = ctx.createGain(), harm = ctx.createGain();
    const stop = this.envelope(g, t, 0.09, vel * 0.085, t + dur * 0.96, 0.35);
    const tone = this.osc("sine", f), second = this.osc("sine", f * 2);
    harm.gain.value = 0.14;
    const lfo = this.osc("sine", 5.2), depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(11, t + Math.min(0.6, dur));
    lfo.connect(depth);
    depth.connect(tone.detune);
    depth.connect(second.detune);
    tone.connect(g);
    second.connect(harm).connect(g);
    const breath = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), air = ctx.createGain();
    breath.buffer = this.music.noise;
    bp.type = "bandpass";
    bp.frequency.value = f * 2;
    bp.Q.value = 2;
    air.gain.setValueAtTime(0, t);
    air.gain.linearRampToValueAtTime(vel * 0.03, t + 0.03);
    air.gain.setTargetAtTime(vel * 0.006, t + 0.05, 0.08);
    breath.connect(bp).connect(air).connect(g);
    const nodes = [g, harm, depth, bp, air];
    this.pan(g, o.pan || 0, nodes).connect(out);
    this.play([tone, second, lfo, breath], nodes, t, stop);
  }
  /* English horn: a reedy, nasal voice for laments. */
  reed(out, note, t, dur, vel, o = {}) {
    const ctx = this.ctx, f = hz(note);
    const g = ctx.createGain(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), sq = ctx.createGain();
    const stop = this.envelope(g, t, 0.08, vel * 0.11, t + dur * 0.95, 0.4);
    bp.type = "bandpass";
    bp.frequency.value = 1100;
    bp.Q.value = 1.1;
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    const saw = this.osc("sawtooth", f), square = this.osc("square", f, 3);
    sq.gain.value = 0.35;
    const lfo = this.osc("sine", 4.8), depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(9, t + Math.min(0.5, dur));
    lfo.connect(depth);
    depth.connect(saw.detune);
    depth.connect(square.detune);
    saw.connect(bp);
    square.connect(sq).connect(bp);
    bp.connect(lp).connect(g);
    const nodes = [g, bp, lp, sq, depth];
    this.pan(g, o.pan || 0, nodes).connect(out);
    this.play([saw, square, lfo], nodes, t, stop);
  }
  /* French horns: warm saws whose filter swells with the breath. */
  horn(out, note, t, dur, vel, o = {}) {
    const { attack = 0.22, release = 0.7 } = o;
    const ctx = this.ctx, f = hz(note);
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.linearRampToValueAtTime(Math.min(2400, f * 5), t + attack * 1.3);
    lp.frequency.setTargetAtTime(Math.min(1600, f * 3), t + attack * 1.4, 0.4);
    const stop = this.envelope(g, t, attack, vel * 0.06, t + dur * 0.97, release);
    const a = this.osc("sawtooth", f, -4), b = this.osc("sawtooth", f, 4);
    a.connect(lp);
    b.connect(lp);
    lp.connect(g);
    const nodes = [g, lp];
    this.pan(g, o.pan || 0, nodes).connect(out);
    this.play([a, b], nodes, t, stop);
  }
  /* Timpani: a pitched thud that settles onto its note, with a skin slap. */
  timpani(out, note, t, vel, o = {}) {
    const ctx = this.ctx, f = hz(note), decay = o.decay ?? 1.8;
    const g = ctx.createGain(), p = ctx.createGain(), slap = ctx.createGain(), lp = ctx.createBiquadFilter();
    const drum = this.osc("sine", f), partial = this.osc("sine", f * 1.5);
    drum.frequency.setValueAtTime(f * 1.35, t);
    drum.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.32, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.004, decay / 4);
    p.gain.setValueAtTime(0, t);
    p.gain.linearRampToValueAtTime(vel * 0.1, t + 0.004);
    p.gain.setTargetAtTime(0, t + 0.004, decay / 9);
    const noise = ctx.createBufferSource();
    noise.buffer = this.music.noise;
    lp.type = "lowpass";
    lp.frequency.value = 700;
    slap.gain.setValueAtTime(vel * 0.12, t);
    slap.gain.setTargetAtTime(0, t, 0.02);
    drum.connect(g);
    partial.connect(p).connect(g);
    noise.connect(lp).connect(slap).connect(g);
    g.connect(out);
    this.play([drum, partial, noise], [g, p, slap, lp], t, t + decay);
  }
  roll(out, note, t, length, vel, hits = 10) {
    for (let i = 0; i < hits; i++)
      this.timpani(out, note, t + (i * length) / hits + (this.rand() - 0.5) * 0.01, vel * (0.35 + (0.65 * i) / hits), { decay: 0.9 });
  }
  /* Taiko: a deep drop in pitch with a short skin hit. */
  taiko(out, t, vel) {
    const ctx = this.ctx;
    const g = ctx.createGain(), slap = ctx.createGain(), lp = ctx.createBiquadFilter();
    const drum = this.osc("sine", 110);
    drum.frequency.setValueAtTime(110, t);
    drum.frequency.exponentialRampToValueAtTime(46, t + 0.16);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.004, 0.14);
    const noise = ctx.createBufferSource();
    noise.buffer = this.music.noise;
    lp.type = "lowpass";
    lp.frequency.value = 1100;
    slap.gain.setValueAtTime(vel * 0.14, t);
    slap.gain.setTargetAtTime(0, t, 0.015);
    drum.connect(g);
    noise.connect(lp).connect(slap).connect(g);
    g.connect(out);
    this.play([drum, noise], [g, slap, lp], t, t + 0.75);
  }
  /* Contrabass drone under everything in the deep. */
  drone(out, note, t, dur, vel) {
    const ctx = this.ctx, f = hz(note);
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 440; // keep a few overtones so laptop speakers carry it
    lp.Q.value = 0.8;
    const stop = this.envelope(g, t, 2.5, vel * 0.036, t + dur, 3);
    const a = this.osc("sawtooth", f, -3), b = this.osc("sine", f);
    a.connect(lp);
    b.connect(lp);
    lp.connect(g).connect(out);
    this.play([a, b], [g, lp], t, stop);
  }
  /* Moving air in the tunnels: filtered noise that drifts. Returns its stop. */
  air(out, t, vel, { center = 400, spread = 240, rate = 0.045 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.music.noise;
    src.loop = true;
    bp.type = "bandpass";
    bp.frequency.value = center;
    bp.Q.value = 0.9;
    const lfo = this.osc("sine", rate), depth = ctx.createGain();
    depth.gain.value = spread;
    lfo.connect(depth).connect(bp.frequency);
    const swell = this.osc("sine", rate * 0.61), swellDepth = ctx.createGain();
    swellDepth.gain.value = vel * 0.02;
    swell.connect(swellDepth).connect(g.gain);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.04, t + 4);
    src.connect(bp).connect(g).connect(out);
    const sources = [src, lfo, swell];
    for (const s of sources) s.start(t);
    this.music.voices++;
    let stopped = false;
    return (at) => {
      if (stopped) return;
      stopped = true;
      g.gain.setTargetAtTime(0, at, 0.8);
      for (const s of sources) s.stop(at + 4);
      src.onended = () => {
        for (const n of [...sources, bp, g, depth, swellDepth])
          try {
            n.disconnect();
          } catch {}
        this.music.voices--;
      };
    };
  }
}

/* A piece's own mix: channels with reverb sends, faded in and out as one. */
class Stem {
  constructor(music, fadeIn) {
    const ctx = music.ctx, t = ctx.currentTime;
    this.music = music;
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    for (const g of [this.dry, this.wet]) {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + fadeIn);
    }
    this.dry.connect(music.bus);
    this.wet.connect(music.reverb);
    this.channels = new Map();
    // One gentle vibrato shared by every string and choir voice in the piece.
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 5.1;
    this.vibrato = ctx.createGain();
    this.vibrato.gain.value = 6;
    this.lfo.connect(this.vibrato);
    this.lfo.start(t);
    this.stops = [];
  }
  channel(name, gain = 1, wet = 0.35) {
    if (!this.channels.has(name)) {
      const ctx = this.music.ctx, input = ctx.createGain(), send = ctx.createGain();
      input.gain.value = gain;
      send.gain.value = wet;
      input.connect(this.dry);
      input.connect(send).connect(this.wet);
      this.channels.set(name, { input, send });
    }
    return this.channels.get(name).input;
  }
  fadeOut(seconds) {
    const t = this.music.ctx.currentTime;
    for (const g of [this.dry, this.wet]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + seconds);
    }
    for (const stop of this.stops) stop(t + seconds);
    try {
      this.lfo.stop(t + seconds + 12);
    } catch {}
    this.lfo.onended = () => {
      for (const { input, send } of this.channels.values()) {
        input.disconnect();
        send.disconnect();
      }
      for (const n of [this.lfo, this.vibrato, this.dry, this.wet])
        try {
          n.disconnect();
        } catch {}
    };
  }
}

/* A piece walks its plan of sections, one bar at a time. */
class Piece {
  constructor(music, area, fadeIn = 3) {
    this.music = music;
    this.area = area;
    this.score = SCORE[area];
    this.stem = new Stem(music, fadeIn);
    this.inst = music.orchestra;
    this.rand = music.rand;
    this.next = null;
    this.planIndex = 0;
    this.barInSection = 0;
    this.done = false;
    this.lastChord = null;
    this.start();
  }
  start() {}
  bpm() {
    return 60;
  }
  get sectionName() {
    return this.score.plan[this.planIndex % this.score.plan.length];
  }
  pump(until) {
    const ctx = this.music.ctx;
    if (this.next === null) this.next = ctx.currentTime + 0.15;
    while (!this.done && this.next < until) {
      const beat = 60 / this.bpm();
      const name = this.sectionName;
      const chords = this.score.sections[name];
      const symbol = chords[this.barInSection];
      // How many bars this chord holds, so pads swell once, not every bar.
      let hold = 1;
      while (this.barInSection + hold < chords.length && chords[this.barInSection + hold] === symbol) hold++;
      const fresh = symbol !== this.lastChord || this.barInSection === 0;
      this.bar({
        t: this.next,
        beat,
        bar: beat * this.score.meter,
        name,
        index: this.barInSection,
        length: chords.length,
        chord: chord(symbol),
        hold: fresh ? hold : 0,
        tune: this.score.tunes[name]?.[this.barInSection],
      });
      this.lastChord = symbol;
      this.next += beat * this.score.meter;
      if (++this.barInSection >= chords.length) {
        this.barInSection = 0;
        this.planIndex++;
        if (this.area === "lament") this.done = true;
      }
    }
  }
  /* Play a composed bar of melody with an instrument function. */
  melody(tune, t, beat, play) {
    let at = 0;
    for (const [name, beats] of tune) {
      if (name !== "r") play(midi(name), t + at * beat, beats * beat);
      at += beats;
    }
  }
  /* A creature comes near or leaves: swell or fade the tension at once, and
   * if it just appeared, fill the rest of the bar already queued. */
  sense(level) {
    if (!this.root) return;
    const ctx = this.music.ctx, now = ctx.currentTime;
    const ch = this.stem.channel("danger", 0, 0.45);
    ch.gain.setTargetAtTime(Math.min(1, level) * 0.9, now, level > (this.felt || 0) ? 0.35 : 0.9);
    if (level >= 0.05 && (this.felt || 0) < 0.05 && this.next !== null && this.next - now > 0.6) {
      const I = this.inst, v = this.stem.vibrato, dur = this.next - now;
      I.strings(ch, this.root, now + 0.02, dur, 0.5, { attack: 0.7, release: 1.2, tremolo: 12, bright: 1.25, vibrato: v, pan: -0.2 });
      I.strings(ch, this.root + 1, now + 0.02, dur, 0.38, { attack: 0.9, release: 1.2, tremolo: 13, bright: 1.25, vibrato: v, pan: 0.2 });
      I.timpani(ch, this.root + 12, now + 0.05, 0.55, { decay: 0.9 });
      I.timpani(ch, this.root + 12, now + 0.05 + (60 / this.bpm()) * 0.42, 0.38, { decay: 0.8 });
    }
    this.felt = level;
  }
  danger(b, root) {
    this.root = root;
    const level = this.music.scene.danger;
    const ch = this.stem.channel("danger", 0, 0.45);
    if (this.felt === undefined) {
      // First bar of the piece: start at the current level of danger.
      this.felt = level;
      ch.gain.setValueAtTime(Math.min(1, level) * 0.9, b.t);
    }
    if (level < 0.05) return;
    const I = this.inst, v = this.stem.vibrato;
    I.strings(ch, root, b.t, b.bar + 0.4, 0.5, { attack: 1.1, release: 1.4, tremolo: 12, bright: 1.25, vibrato: v, pan: -0.2 });
    I.strings(ch, root + 1, b.t, b.bar + 0.4, 0.38, { attack: 1.4, release: 1.4, tremolo: 13, bright: 1.25, vibrato: v, pan: 0.2 });
    if (level > 0.5)
      I.strings(ch, root + 42, b.t + b.beat, b.bar, 0.12, { attack: 1.6, release: 1.2, tremolo: 15, bright: 1.6, pan: 0.4 });
    // A heartbeat: lub-dub on the downbeat, again mid-bar when it's close.
    I.timpani(ch, root + 12, b.t, 0.55, { decay: 0.9 });
    I.timpani(ch, root + 12, b.t + b.beat * 0.42, 0.38, { decay: 0.8 });
    if (level > 0.6) {
      I.timpani(ch, root + 12, b.t + b.beat * 2, 0.5, { decay: 0.9 });
      I.timpani(ch, root + 12, b.t + b.beat * 2.42, 0.34, { decay: 0.8 });
    }
  }
}

class TownPiece extends Piece {
  bpm() {
    return 66;
  }
  bar(b) {
    const I = this.inst, s = this.stem, r = this.rand, v = s.vibrato, c = b.chord;
    const low = s.channel("low", 1, 0.25), pad = s.channel("pad", 1, 0.4), harp = s.channel("harp", 1, 0.35);
    const lead = s.channel("lead", 1, 0.4), sparkle = s.channel("sparkle", 1, 0.6), choir = s.channel("choir", 1, 0.55);
    const bass = above(c.bass, 38);
    if (b.hold) {
      const dur = b.bar * b.hold;
      I.strings(low, bass, b.t, dur, 0.55, { attack: 0.6, release: 1.4, bright: 0.65, vibrato: v });
      voicing(c, 57, 70).forEach((n, i) =>
        I.strings(pad, n, b.t + i * 0.03, dur, b.name === "dawn" ? 0.26 : 0.32, {
          attack: 1.2, release: 2, bright: 0.85, vibrato: v, pan: i % 2 ? 0.3 : -0.3,
        }),
      );
      if (b.name === "B" || b.name === "reprise")
        voicing(c, 60, 72).forEach((n) => I.choir(choir, n, b.t, dur, 0.22, { vowel: "oo", vibrato: v }));
    }
    // Harp: quarter-note ripples at dawn, flowing eighths once the town wakes.
    const notes = arpeggio(c, bass + 12, 6);
    const flowing = b.name !== "dawn";
    const shape = flowing && b.index % 2 ? [0, 1, 2, 3, 4, 3] : [0, 1, 2, 3, 4, 5];
    const step = flowing ? b.beat / 2 : b.beat;
    for (let i = 0; i < (flowing ? 6 : 3); i++) {
      const n = notes[shape[i]];
      if (n === undefined) continue;
      I.harp(harp, n, b.t + i * step + (r() - 0.5) * 0.012, (i === 0 ? 0.62 : 0.44) * (0.9 + r() * 0.2), { pan: -0.35 + i * 0.12 });
    }
    // The melody: flute for the first theme, a singing violin for the second,
    // English horn low with a high flute line on the reprise.
    if (b.tune) {
      if (b.name === "A")
        this.melody(b.tune, b.t, b.beat, (n, t, d) => I.flute(lead, n, t, d, 0.62, { pan: 0.1 }));
      else if (b.name === "B")
        this.melody(b.tune, b.t, b.beat, (n, t, d) =>
          I.strings(lead, n, t, d, 0.7, { attack: 0.14, release: 0.6, voices: 3, detune: 6, bright: 1.25, vibrato: v, pan: 0.1 }),
        );
      else {
        this.melody(b.tune, b.t, b.beat, (n, t, d) => I.reed(lead, n - 12, t, d, 0.55, { pan: -0.1 }));
        const third = voicing(c, 74, 86)[1];
        if (third) I.flute(lead, third, b.t, b.bar * 0.95, 0.3, { pan: 0.25 });
      }
    }
    // Celesta glints in the quiet sections and at the end of each phrase.
    if ((b.name === "dawn" || b.name === "interlude") && r() < 0.55) {
      const high = voicing(c, 79, 91);
      I.celesta(sparkle, high[Math.floor(r() * high.length)], b.t + b.beat * (1.5 + Math.floor(r() * 2) * 0.5), 0.4, { pan: r() - 0.5 });
    }
    if (b.index === b.length - 1 && b.name !== "dawn") {
      const high = voicing(c, 81, 93).reverse();
      high.slice(0, 3).forEach((n, i) => I.celesta(sparkle, n, b.t + b.beat * (1 + i * 0.5), 0.3, { pan: 0.4 - i * 0.3 }));
    }
  }
}

class CavePiece extends Piece {
  get dark() {
    return Math.max(0, Math.min(1, (this.music.scene.depth - 1) / 14));
  }
  bpm() {
    return 54 - 8 * this.dark;
  }
  start() {
    const dark = this.dark;
    this.stem.stops.push(
      this.inst.air(this.stem.channel("air", 1, 0.3), this.music.ctx.currentTime + 0.1, 0.6 + 0.4 * dark, {
        center: 380 - 120 * dark,
      }),
    );
  }
  bar(b) {
    const I = this.inst, s = this.stem, r = this.rand, v = s.vibrato, c = b.chord, dark = this.dark;
    const depth = this.music.scene.depth;
    const low = s.channel("low", 1, 0.3), pad = s.channel("pad", 1, 0.5), glint = s.channel("glint", 1, 0.75);
    const choir = s.channel("choir", 1, 0.6), lead = s.channel("lead", 1, 0.55), drums = s.channel("drums", 1, 0.5);
    // Drone on D and A, renewed every four bars with an overlap.
    if (b.index % 4 === 0) {
      const dur = b.bar * 4 + 1.5;
      I.drone(low, 38, b.t, dur, 0.5 + 0.1 * dark);
      I.drone(low, 45, b.t, dur, 0.3 + 0.1 * dark);
      I.choir(choir, 50, b.t, dur, 0.2 + 0.05 * dark, { vowel: "mm", attack: 3, release: 3, vibrato: v });
      I.choir(choir, 57, b.t + 0.4, dur, 0.12 + 0.04 * dark, { vowel: "mm", attack: 3.4, release: 3, vibrato: v });
    }
    if (b.hold && b.name !== "still") {
      const dur = b.bar * b.hold;
      const notes = voicing(c, 50 - Math.round(2 * dark), 66);
      notes.forEach((n, i) =>
        I.strings(pad, n, b.t + i * 0.05, dur, 0.38 - 0.1 * dark, {
          attack: 2.2, release: 3, bright: 0.8 - 0.3 * dark, vibrato: v, pan: i % 2 ? 0.35 : -0.35,
        }),
      );
      // Unease grows with depth: a semitone rub or a tritone in the shadows.
      if (r() < 0.12 + 0.5 * dark) {
        const rub = notes[0] + (r() < 0.5 ? 1 : 6);
        I.strings(pad, rub, b.t + 0.6, dur, 0.16, { attack: 2.8, release: 2.5, bright: 0.6, vibrato: v });
      }
      if (depth >= 3)
        voicing(c, 57, 69).forEach((n) => I.choir(choir, n, b.t + 0.2, dur, 0.1 + 0.07 * dark, { vowel: "oo", attack: 2.4, vibrato: v }));
    }
    // Melody: the cave motif on celesta, or the English horn's lament deeper down.
    if (b.index === 0) this.voice = b.name === "deeper" && depth >= 2 && r() < 0.75 ? "reed" : r() < 0.6 ? "celesta" : null;
    if (b.tune && this.voice === "celesta" && b.name === "hollow")
      this.melody(b.tune, b.t, b.beat, (n, t) => I.celesta(glint, n, t, 0.42, { decay: 3.4, pan: (r() - 0.5) * 0.8 }));
    else if (b.tune && this.voice === "reed" && b.name === "deeper")
      this.melody(b.tune, b.t, b.beat, (n, t, d) => I.reed(lead, n, t, d, 0.5, { pan: -0.15 }));
    else if (b.name !== "still") {
      const scale = [62, 64, 65, 69, 72].map((n) => n + 12);
      for (let beat = 0; beat < 4; beat++)
        if (r() < 0.2 - 0.1 * dark)
          I.celesta(glint, scale[Math.floor(r() * scale.length)] + (r() < 0.3 ? 12 : 0), b.t + (beat + (r() < 0.5 ? 0.5 : 0)) * b.beat, 0.22 + r() * 0.12, {
            decay: 3, pan: (r() - 0.5) * 1.2,
          });
    } else {
      // Stillness: a low glass bell now and then, and water dripping far off.
      if (r() < 0.35) I.celesta(glint, [62, 65, 69][Math.floor(r() * 3)], b.t + r() * b.beat * 2, 0.3, { bell: true, decay: 4.5, pan: (r() - 0.5) * 0.6 });
      if (r() < 0.4) I.celesta(glint, 88 + Math.floor(r() * 6), b.t + r() * b.bar, 0.1, { decay: 0.7, pan: (r() - 0.5) * 1.6 });
    }
    // Timpani mark the deep; low horns answer far below.
    if (depth >= 4 && b.index === 0) I.timpani(drums, 38, b.t, 0.22 + 0.25 * dark);
    if (depth >= 4 && b.name === "deeper" && b.index === 5) I.timpani(drums, 33, b.t, 0.3 + 0.2 * dark);
    if (depth >= 9 && b.index === b.length - 1 && b.name !== "still") I.roll(drums, 38, b.t + b.beat * 2, b.beat * 2, 0.3 + 0.15 * dark);
    if (depth >= 11 && b.index % 4 === 0 && b.name !== "still") {
      I.horn(low, 50, b.t + b.beat, b.bar * 2, 0.2 + 0.12 * dark, { attack: 1.2, release: 1.8 });
      I.horn(low, 45, b.t + b.beat, b.bar * 2, 0.18 + 0.12 * dark, { attack: 1.4, release: 1.8 });
    }
    this.danger(b, 38);
  }
}

class VolcanoPiece extends Piece {
  bpm() {
    return 72 + 2 * Math.max(0, this.music.scene.depth - 1);
  }
  start() {
    this.stem.stops.push(
      this.inst.air(this.stem.channel("air", 1, 0.25), this.music.ctx.currentTime + 0.1, 0.9, { center: 240, spread: 140, rate: 0.07 }),
    );
  }
  bar(b) {
    const I = this.inst, s = this.stem, r = this.rand, v = s.vibrato, c = b.chord;
    const low = s.channel("low", 1, 0.25), drums = s.channel("drums", 1, 0.4), brass = s.channel("brass", 1, 0.45);
    const choir = s.channel("choir", 1, 0.55), pad = s.channel("pad", 1, 0.45), glint = s.channel("glint", 1, 0.7);
    if (b.hold) {
      const dur = b.bar * b.hold;
      I.drone(low, 36, b.t, dur + 1, 0.55);
      I.drone(low, 43, b.t, dur + 1, 0.32);
      if (b.name === "fire")
        voicing(c, 55, 67).forEach((n, i) => I.choir(choir, n, b.t, dur, 0.24, { vowel: "ah", attack: 0.9, vibrato: v, pan: i % 2 ? 0.25 : -0.25 }));
      else if (b.name === "smoulder")
        voicing(c, 48, 62).forEach((n, i) =>
          I.strings(pad, n, b.t, dur, 0.24, { attack: 1.5, release: 2, tremolo: 9, bright: 0.9, vibrato: v, pan: i % 2 ? 0.3 : -0.3 }),
        );
    }
    // The ostinato: driving low strings, accented on the strong beats.
    if (b.name === "fire") {
      const root = above(c.bass, 36);
      [0, 0, 12, 0, 7, 0, 12, 7].forEach((step, i) =>
        I.strings(low, root + step, b.t + i * (b.beat / 2), b.beat * 0.42, i % 4 === 0 ? 0.5 : 0.32, {
          attack: 0.012, release: 0.14, bright: 1.1, voices: 2,
        }),
      );
      [[0, 0.75], [1.5, 0.34], [2, 0.6], [3.5, 0.38]].forEach(([at, vel]) => I.taiko(drums, b.t + at * b.beat, vel));
      if (b.index % 2) I.taiko(drums, b.t + 3.75 * b.beat, 0.28);
      if (b.tune && (this.planIndex % 4 === 1 || r() < 0.5))
        this.melody(b.tune, b.t, b.beat, (n, t, d) => {
          I.horn(brass, n, t, d, 0.5, { pan: -0.1 });
          I.horn(brass, n - 12, t, d, 0.28, { pan: 0.15 });
        });
    } else if (b.name === "smoulder") {
      I.taiko(drums, b.t, 0.48);
      I.taiko(drums, b.t + 2 * b.beat, 0.3);
      if (b.index === b.length - 1) I.roll(drums, 36, b.t + b.beat * 2, b.beat * 2, 0.5, 12);
    } else if (r() < 0.45) I.celesta(glint, [60, 67, 63][Math.floor(r() * 3)], b.t + r() * b.beat * 2, 0.3, { bell: true, decay: 4 });
    this.danger(b, 36);
  }
}

class LamentPiece extends Piece {
  bpm() {
    return 50;
  }
  bar(b) {
    const I = this.inst, s = this.stem, v = s.vibrato, c = b.chord;
    const pad = s.channel("pad", 1, 0.55), lead = s.channel("lead", 1, 0.6), drums = s.channel("drums", 1, 0.5);
    const dur = b.bar * (b.index === b.length - 1 ? 1.6 : 1);
    I.strings(pad, above(c.bass, 38), b.t, dur, 0.5, { attack: 0.8, release: 3, bright: 0.6, vibrato: v });
    voicing(c, 55, 69).forEach((n, i) => {
      I.strings(pad, n, b.t, dur, 0.3, { attack: 1.2, release: 3, bright: 0.7, vibrato: v, pan: i % 2 ? 0.3 : -0.3 });
      I.choir(pad, n, b.t, dur, 0.16, { vowel: "ah", attack: 1.6, release: 3, vibrato: v });
    });
    if (b.tune) this.melody(b.tune, b.t, b.beat, (n, t, d) => I.reed(lead, n, t, d, 0.5));
    if (b.index === 0) I.timpani(drums, 38, b.t, 0.4);
    if (b.index === b.length - 1) I.timpani(drums, 33, b.t, 0.35, { decay: 3 });
  }
}

const PIECES = { town: TownPiece, cave: CavePiece, volcano: VolcanoPiece, lament: LamentPiece };

/* A hall: stereo decaying noise that darkens as it fades. */
function hallImpulse(ctx, seconds = 3.4, rand = Math.random) {
  const rate = ctx.sampleRate, length = Math.floor(rate * seconds), preDelay = Math.floor(rate * 0.022);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = preDelay; i < length; i++) {
      const age = (i - preDelay) / (length - preDelay);
      const k = 0.25 + 0.7 * age; // later reflections lose their highs
      smooth = smooth * k + (rand() * 2 - 1) * (1 - k);
      data[i] = smooth * Math.pow(1 - age, 2.2) * (1.4 + age);
    }
  }
  return impulse;
}

/* ───────────────────────────── Soundtrack ───────────────────────────── */

export function areaFor(level, over) {
  if (over) return "lament";
  return !level ? "town" : level > 15 ? "volcano" : "cave";
}

export class Soundtrack {
  /* `getContext` returns the shared AudioContext (or an OfflineAudioContext). */
  constructor(getContext, { seed = (Math.random() * 2 ** 32) >>> 0, volume = 0.7 } = {}) {
    this.getContext = getContext;
    this.rand = seeded(seed);
    this.volume = volume;
    this.enabled = false;
    this.scene = { level: 0, depth: 0, over: false, interior: false, danger: 0 };
    this.piece = null;
    this.voices = 0;
    this.ctx = null;
    this.timer = null;
  }
  graph() {
    const ctx = this.getContext();
    if (this.ctx === ctx) return ctx;
    this.ctx = ctx;
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = this.rand() * 2 - 1;
    this.noise = noise;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 16;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.03;
    this.compressor.release.value = 0.5;
    this.bus = ctx.createGain(); // ducked while a shop or panel is open
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = hallImpulse(ctx, 3.4, this.rand);
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = 0.55;
    this.reverb.connect(reverbOut).connect(this.bus);
    this.bus.connect(this.compressor).connect(this.master).connect(ctx.destination);
    this.orchestra = new Orchestra(this);
    return ctx;
  }
  level() {
    return this.enabled ? 0.9 * this.volume * this.volume : 0;
  }
  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.ctx) this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.15);
  }
  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    if (!on) {
      if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      clearInterval(this.timer);
      this.timer = null;
      return;
    }
    try {
      this.graph();
    } catch {
      this.enabled = false;
      return;
    }
    this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.4);
    if (this.piece) this.piece.next = null; // resume from now, not from where it paused
    this.apply();
    const offline = typeof OfflineAudioContext !== "undefined" && this.ctx instanceof OfflineAudioContext;
    if (!this.timer && !offline)
      this.timer = setInterval(() => this.pump(), 150);
  }
  /* Where the hero is: level, death, an open panel, how close danger is. */
  setScene({ level = 0, over = false, interior = false, danger = 0 } = {}) {
    this.scene = { level, depth: level > 15 ? level - 15 : level, over, interior, danger: Math.max(0, Math.min(1, danger)) };
    if (this.enabled) this.apply();
  }
  apply() {
    const area = areaFor(this.scene.level, this.scene.over);
    if (this.piece?.area !== area) {
      if (this.piece) this.piece.stem.fadeOut(area === "lament" ? 1.2 : 2.5);
      this.piece = new PIECES[area](this, area, area === "lament" ? 0.2 : 3);
    }
    this.bus.gain.setTargetAtTime(this.scene.interior ? 0.4 : 1, this.ctx.currentTime, 0.35);
    this.piece.sense?.(this.scene.danger);
    this.pump();
  }
  pump(horizon = 0.8) {
    if (!this.enabled || !this.ctx || this.ctx.state === "suspended" || !this.piece) return;
    if (this.voices > 140) return; // never pile up voices on a struggling machine
    try {
      this.piece.pump(this.ctx.currentTime + horizon);
    } catch {
      /* Music is optional; never let it break play. */
    }
  }
  /* Render ahead for offline previews and tests. */
  renderAhead(seconds) {
    this.piece?.pump(seconds);
  }
  status() {
    return {
      enabled: this.enabled,
      area: this.piece?.area || null,
      section: this.piece?.sectionName || null,
      depth: this.scene.depth,
      danger: this.scene.danger,
      interior: this.scene.interior,
      voices: this.voices,
      context: this.ctx?.state || null,
      volume: this.volume,
    };
  }
}

/* Render a stretch of one area's music offline (for previews and tests). */
export async function renderMusic({ level = 0, over = false, danger = 0, interior = false, seconds = 12, sampleRate = 44100, seed = 7 } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const music = new Soundtrack(() => ctx, { seed, volume: 1 });
  music.setScene({ level, over, danger, interior });
  music.setEnabled(true);
  music.master.gain.cancelScheduledValues(0);
  music.master.gain.setValueAtTime(music.level(), 0);
  music.renderAhead(seconds);
  return ctx.startRendering();
}
