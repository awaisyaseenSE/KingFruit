/**
 * Procedural background music (Phase 6). Original compositions written as note patterns and
 * played with small Web Audio synths: no audio files, nothing licensed.
 *
 * Tracks (all in a bright major key, looping 8–16 bars):
 *  - menu    gentle marimba arpeggios, a warm pad and a bell melody (92 BPM)
 *  - match   bouncy bass, light drums and a playful lead (116 BPM)
 *  - crown   the match theme, faster with a driving beat once the Golden Crown appears (128 BPM)
 *  - results a calm version of the menu theme
 * Stings: a victory fanfare and a friendly "try again" phrase (then the results loop).
 *
 * A look-ahead scheduler (setInterval on the audio clock, the standard Web Audio pattern) queues
 * notes ~0.25 s ahead. Tracks crossfade; pausing the game ducks the music. Everything goes
 * through the music bus, so the Music volume setting controls it.
 */

export type TrackId = 'menu' | 'match' | 'crown' | 'results';

const NOTE: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
/** 'E5' → frequency in Hz (A4 = 440). */
export function hz(n: string): number {
  const m = /^([A-G]#?)(\d)$/.exec(n);
  if (!m) return 0;
  const semis = NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69;
  return 440 * Math.pow(2, semis / 12);
}

/** Eight eighth-notes per bar; '.' is a rest, '-' holds the previous note. */
type Bar = string[];
const bar = (s: string): Bar => s.trim().split(/\s+/);

interface Track {
  bpm: number;
  chords: string[][]; // per bar: chord tones (low octave)
  lead: Bar[];
  bass: Bar[];
  /** Drum pattern per eighth: k = kick, s = snare/clap, h = hat, combinations like 'kh'. */
  drums?: string[];
  arp?: boolean;
  pad?: boolean;
  bell?: boolean;
  leadGain: number;
}

// ---- Compositions --------------------------------------------------------

const C = ['C3', 'E3', 'G3'];
const G = ['G2', 'B2', 'D3'];
const Am = ['A2', 'C3', 'E3'];
const F = ['F2', 'A2', 'C3'];

const MATCH_LEAD: Bar[] = [
  bar('E5 . G5 . A5 G5 E5 .'),
  bar('D5 . G5 . B5 A5 G5 .'),
  bar('C5 . E5 . A5 G5 E5 .'),
  bar('F5 . A5 . C6 - A5 .'),
  bar('G5 E5 D5 C5 . E5 . G5'),
  bar('B4 D5 G5 . F5 E5 D5 .'),
  bar('C5 E5 A5 . G5 . E5 .'),
  bar('F5 . E5 . D5 . C5 .'),
  bar('E5 . G5 . A5 G5 E5 .'),
  bar('D5 . G5 . B5 A5 G5 .'),
  bar('C5 . E5 . A5 G5 E5 .'),
  bar('F5 . A5 . C6 - D6 .'),
  bar('E6 . D6 C6 . B5 . A5'),
  bar('G5 . B5 . D6 . B5 .'),
  bar('C6 B5 A5 G5 . E5 . C5'),
  bar('D5 . F5 . G5 - - .'),
];
const MATCH_BASS: Bar[] = [
  bar('C2 . C3 . G2 . C3 .'),
  bar('G2 . G3 . D3 . G3 .'),
  bar('A2 . A3 . E3 . A3 .'),
  bar('F2 . F3 . C3 . F3 .'),
];
const MATCH_CHORDS = [C, G, Am, F];

const MENU_LEAD: Bar[] = [
  bar('. . C6 - . . A5 -'),
  bar('G5 - - - . . . .'),
  bar('. . F5 - . . A5 -'),
  bar('C6 - - - . . G5 .'),
  bar('. . C6 - . . D6 -'),
  bar('E6 - - - . . C6 .'),
  bar('. . A5 - G5 - F5 -'),
  bar('G5 - - - . . . .'),
];
const MENU_BASS: Bar[] = [bar('F2 - - - C3 - - -'), bar('D2 - - - A2 - - -'), bar('A#1 - - - F2 - - -'), bar('C2 - - - G2 - - -')];
const MENU_CHORDS = [
  ['F3', 'A3', 'C4'],
  ['D3', 'F3', 'A3'],
  ['A#2', 'D3', 'F3'],
  ['C3', 'E3', 'G3'],
];

const TRACKS: Record<TrackId, Track> = {
  menu: { bpm: 92, chords: MENU_CHORDS, lead: MENU_LEAD, bass: MENU_BASS, arp: true, pad: true, bell: true, leadGain: 0.05 },
  results: { bpm: 84, chords: MENU_CHORDS, lead: MENU_LEAD, bass: MENU_BASS, pad: true, bell: true, leadGain: 0.035 },
  match: {
    bpm: 116,
    chords: MATCH_CHORDS,
    lead: MATCH_LEAD,
    bass: MATCH_BASS,
    drums: ['kh', 'h', 'sh', 'h', 'kh', 'kh', 'sh', 'h'],
    leadGain: 0.045,
  },
  crown: {
    bpm: 128,
    chords: MATCH_CHORDS,
    lead: MATCH_LEAD,
    bass: MATCH_BASS,
    drums: ['kh', 'h', 'sh', 'kh', 'kh', 'h', 'sh', 'hh'],
    arp: true,
    leadGain: 0.05,
  },
};


// ---- Player -------------------------------------------------------------

export class MusicPlayer {
  private readonly out: GainNode;
  private readonly duckFilter: BiquadFilterNode;
  private trackGain: GainNode | null = null;
  private track: TrackId | null = null;
  private step = 0;
  private nextTime = 0;
  private timer = 0;
  private stingUntil = 0;
  private noise: AudioBuffer | null = null;
  /** The track that should play (even before audio is unlocked). */
  wanted: TrackId | null = null;

  constructor(
    private readonly ctx: AudioContext,
    bus: AudioNode,
  ) {
    this.duckFilter = ctx.createBiquadFilter();
    this.duckFilter.type = 'lowpass';
    this.duckFilter.frequency.value = 18000;
    this.out = ctx.createGain();
    this.out.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.out.connect(this.duckFilter).connect(comp).connect(bus);
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  get current(): TrackId | null {
    return this.track;
  }

  /** Crossfade to a track (no-op if it is already playing). */
  play(id: TrackId, fade = 1.2): void {
    this.wanted = id;
    if (this.track === id && this.trackGain) return;
    const t = this.ctx.currentTime;
    if (this.trackGain) {
      const g = this.trackGain;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      window.setTimeout(() => g.disconnect(), (fade + 0.5) * 1000);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fade);
    g.connect(this.out);
    this.trackGain = g;
    // Keep the bar position when switching between the two match themes (same music).
    const keep = (this.track === 'match' && id === 'crown') || (this.track === 'crown' && id === 'match');
    this.track = id;
    if (keep) this.nextTime = Math.max(this.nextTime, t + 0.06);
    else {
      this.step = 0;
      this.nextTime = t + 0.08;
    }
  }

  stop(fade = 0.8): void {
    this.wanted = null;
    if (!this.trackGain) return;
    const t = this.ctx.currentTime;
    const g = this.trackGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + fade);
    window.setTimeout(() => g.disconnect(), (fade + 0.5) * 1000);
    this.trackGain = null;
    this.track = null;
  }

  /** Pause menu: softer and muffled. */
  duck(on: boolean): void {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(on ? 0.4 : 1, t, 0.15);
    this.duckFilter.frequency.setTargetAtTime(on ? 900 : 18000, t, 0.15);
  }

  /** Victory fanfare or friendly defeat phrase, then the calm results loop. */
  sting(kind: 'victory' | 'defeat'): void {
    this.stop(0.4);
    const t = this.ctx.currentTime + 0.15;
    const g = this.ctx.createGain();
    g.gain.value = 1;
    g.connect(this.out);
    let end: number;
    if (kind === 'victory') {
      // Rising brass arpeggio, a held major chord with bells, then a bright tag.
      const brass = (n: string, at: number, dur: number, gain = 0.06) => this.brass(g, hz(n), at, dur, gain);
      ['G4', 'C5', 'E5', 'G5'].forEach((n, i) => brass(n, t + i * 0.14, 0.2));
      for (const n of ['C4', 'E4', 'G4', 'C5']) brass(n, t + 0.6, 1.4, 0.04);
      ['E6', 'G6', 'C7'].forEach((n, i) => this.bellNote(g, hz(n), t + 0.65 + i * 0.12, 1.2, 0.035));
      ['A4', 'C5', 'F5'].forEach((n, i) => brass(n, t + 2.1 + i * 0.12, 0.2, 0.05));
      for (const n of ['G4', 'B4', 'D5', 'G5']) brass(n, t + 2.5, 0.35, 0.04);
      for (const n of ['C4', 'E4', 'G4', 'C5', 'E5']) brass(n, t + 2.95, 1.6, 0.035);
      this.bellNote(g, hz('C7'), t + 3.0, 1.6, 0.04);
      this.kick(g, t + 0.6, 0.5);
      this.kick(g, t + 2.95, 0.5);
      end = t + 4.6;
    } else {
      // Gentle, hopeful: a soft descending phrase that lifts at the end.
      ['E5', 'D5', 'C5', 'A4'].forEach((n, i) => this.pluck(g, hz(n), t + i * 0.3, 0.5, 0.05));
      for (const n of ['F3', 'A3', 'C4']) this.pad(g, hz(n), t + 1.2, 1.6, 0.018);
      ['C5', 'D5', 'E5', 'G5'].forEach((n, i) => this.pluck(g, hz(n), t + 2.0 + i * 0.18, 0.4, 0.045));
      for (const n of ['C4', 'E4', 'G4']) this.pad(g, hz(n), t + 2.7, 1.8, 0.02);
      this.bellNote(g, hz('G6'), t + 2.75, 1.4, 0.025);
      end = t + 4.4;
    }
    this.stingUntil = end;
    window.setTimeout(() => g.disconnect(), (end - this.ctx.currentTime + 1) * 1000);
    this.wanted = 'results';
  }

  dispose(): void {
    window.clearInterval(this.timer);
  }

  /* ---------------------------------------------------------------- */

  private schedule(): void {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    // After a sting, settle into the wanted loop.
    if (!this.track && this.wanted && ctx.currentTime >= this.stingUntil - 0.2) this.play(this.wanted, 2);
    if (!this.track || !this.trackGain) return;
    const tr = TRACKS[this.track];
    const eighth = 60 / tr.bpm / 2;
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05; // after a long suspend
    while (this.nextTime < ctx.currentTime + 0.25) {
      this.playStep(tr, this.step, this.nextTime, eighth, this.trackGain);
      this.step++;
      this.nextTime += eighth;
    }
  }

  private playStep(tr: Track, step: number, t: number, eighth: number, out: AudioNode): void {
    const barIndex = Math.floor(step / 8);
    const e = step % 8;
    const chord = tr.chords[barIndex % tr.chords.length];
    // Lead (and the bell doubling on the menu theme).
    const leadBar = tr.lead[barIndex % tr.lead.length];
    const ln = leadBar[e];
    if (ln && ln !== '.' && ln !== '-') {
      let len = 1;
      while (e + len < 8 && leadBar[e + len] === '-') len++;
      const dur = len * eighth * 0.95;
      if (tr.bell) this.bellNote(out, hz(ln), t, dur + 0.6, tr.leadGain);
      else this.lead(out, hz(ln), t, dur, tr.leadGain);
    }
    // Bass.
    const bassBar = tr.bass[barIndex % tr.bass.length];
    const bn = bassBar[e];
    if (bn && bn !== '.' && bn !== '-') {
      let len = 1;
      while (e + len < 8 && bassBar[e + len] === '-') len++;
      this.bass(out, hz(bn), t, len * eighth * 0.9, tr.pad ? 0.05 : 0.08);
    }
    // Pad: one chord per bar.
    if (tr.pad && e === 0) for (const n of chord) this.pad(out, hz(n), t, eighth * 8, 0.012);
    // Arpeggio: chord tones an octave up, on every eighth.
    if (tr.arp) {
      const n = chord[[0, 1, 2, 1][e % 4]];
      this.pluck(out, hz(n) * 2, t, eighth * 0.9, tr.pad ? 0.022 : 0.018);
    }
    // Drums.
    if (tr.drums) {
      const d = tr.drums[e];
      if (d.includes('k')) this.kick(out, t, 0.32);
      if (d.includes('s')) this.clap(out, t, 0.09);
      if (d.includes('h')) this.hat(out, t, 0.03 * (e % 2 ? 0.7 : 1));
    } else if (tr.pad && e % 2 === 1) this.hat(out, t, 0.008); // a soft shaker on the menu
  }

  /* ---------------- Instruments ---------------- */

  private env(g: GainNode, t: number, attack: number, peak: number, dur: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private osc(out: AudioNode, type: OscillatorType, f: number, t: number, dur: number, gain: number, attack = 0.01, filterHz = 0): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    this.env(g, t, attack, gain, dur);
    if (filterHz) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filterHz;
      o.connect(lp).connect(g);
    } else o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    o.onended = () => g.disconnect();
  }

  private lead(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    this.osc(out, 'square', f, t, Math.max(0.12, dur), gain * 0.55, 0.008, 2600);
    this.osc(out, 'triangle', f, t, Math.max(0.12, dur), gain, 0.008);
  }

  private bellNote(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    this.osc(out, 'sine', f, t, dur, gain, 0.005);
    this.osc(out, 'sine', f * 2.01, t, dur * 0.5, gain * 0.35, 0.005);
  }

  private pluck(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    this.osc(out, 'triangle', f, t, Math.max(0.1, dur), gain, 0.004, 3200);
  }

  private bass(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    this.osc(out, 'triangle', f, t, Math.max(0.12, dur), gain, 0.01);
    this.osc(out, 'sine', f / 2, t, Math.max(0.12, dur), gain * 0.6, 0.01);
  }

  private pad(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    for (const d of [-6, 6]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.detune.value = d;
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.05);
      o.connect(lp).connect(g).connect(out);
      o.start(t);
      o.stop(t + dur * 1.1);
      o.onended = () => g.disconnect();
    }
  }

  private brass(out: AudioNode, f: number, t: number, dur: number, gain: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.linearRampToValueAtTime(2600, t + 0.06);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
    g.gain.setValueAtTime(gain, t + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    o.onended = () => g.disconnect();
  }

  private kick(out: AudioNode, t: number, gain: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    this.env(g, t, 0.003, gain, 0.2);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.25);
    o.onended = () => g.disconnect();
  }

  private noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(this.ctx.sampleRate * 0.3);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  private noiseHit(out: AudioNode, t: number, gain: number, dur: number, type: BiquadFilterType, freq: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    this.env(g, t, 0.002, gain, dur);
    src.connect(f).connect(g).connect(out);
    src.start(t);
    src.stop(t + dur + 0.02);
    src.onended = () => g.disconnect();
  }

  private hat(out: AudioNode, t: number, gain: number): void {
    this.noiseHit(out, t, gain, 0.05, 'highpass', 7000);
  }

  private clap(out: AudioNode, t: number, gain: number): void {
    this.noiseHit(out, t, gain, 0.12, 'bandpass', 1500);
    this.noiseHit(out, t + 0.012, gain * 0.7, 0.1, 'bandpass', 1800);
  }
}
