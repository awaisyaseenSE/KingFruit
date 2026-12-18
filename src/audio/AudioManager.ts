/**
 * Audio buses and procedural UI sounds.
 *
 * - **SFX:** short UI sounds (button pop, toggle tick, whoosh, back) and gameplay sounds (fruit
 *   pickup, golden fruit, evolution, royal fanfare), all synthesised with the Web Audio API
 *   (no audio files). The Sound Effects volume setting controls them.
 * - **Music (Phase 6):** procedural background music and victory/defeat stings
 *   (`audio/Music.ts`) on the music bus; the Music volume setting controls it.
 *
 * The AudioContext is created on the first user gesture (browser autoplay policy). The one-time
 * unlock listeners remove themselves afterwards.
 */

import { MusicPlayer, type TrackId } from './Music';

export type UiSound = 'tap' | 'play' | 'toggle' | 'open' | 'close' | 'tick';
export type GameSound =
  | 'evolve'
  | 'royal'
  | 'golden'
  | 'absorb'
  | 'absorbed'
  | 'powerup'
  | 'dash'
  | 'crownSpawn'
  | 'crownCapture'
  | 'crownSteal'
  | 'crownLost'
  | 'defenseTick'
  | 'countdown'
  | 'go'
  | 'victory'
  | 'defeat'
  | 'coin'
  | 'purchase'
  | 'equip'
  | 'achievement'
  | 'deny'
  | 'firework';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxVolume = 0.8;
  private musicVolume = 0.7;
  private lastTick = 0;
  private lastCoin = 0;
  private music: MusicPlayer | null = null;
  /** Requested before audio was unlocked: started as soon as the context exists. */
  private wantedTrack: TrackId | null = null;

  constructor() {
    const unlock = (): void => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /** True once the browser allowed audio to start. */
  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.ctx && this.sfxBus && this.musicBus) {
      const t = this.ctx.currentTime;
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume, t, 0.02);
      this.musicBus.gain.setTargetAtTime(this.musicVolume, t, 0.02);
    }
  }

  /* ---------------- Music ---------------- */

  /** Crossfade to a background track (starts once the browser allows audio). */
  playMusic(id: TrackId): void {
    this.wantedTrack = id;
    this.music?.play(id);
  }

  stopMusic(): void {
    this.wantedTrack = null;
    this.music?.stop();
  }

  /** Muffle and soften the music (pause menu). */
  duckMusic(on: boolean): void {
    this.music?.duck(on);
  }

  /** Victory or defeat music, then the calm results loop. */
  musicSting(kind: 'victory' | 'defeat'): void {
    this.wantedTrack = 'results';
    this.music?.sting(kind);
  }

  /** The track playing now (tests / debug). */
  get musicTrack(): TrackId | null {
    return this.music?.current ?? null;
  }

  /** Pause everything while the tab is hidden or the game is suspended. */
  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
  }

  play(sound: UiSound): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.sfxVolume <= 0.001) return;
    const t = ctx.currentTime + 0.005;
    switch (sound) {
      case 'tap':
        this.blip(t, 520, 760, 0.09, 0.22, 'triangle');
        this.blip(t + 0.012, 1560, 1900, 0.05, 0.05, 'sine');
        break;
      case 'play':
        this.blip(t, 392, 523, 0.12, 0.22, 'triangle');
        this.blip(t + 0.09, 523, 659, 0.12, 0.2, 'triangle');
        this.blip(t + 0.18, 659, 1046, 0.22, 0.2, 'triangle');
        this.sparkle(t + 0.2);
        break;
      case 'toggle':
        this.blip(t, 880, 1180, 0.06, 0.14, 'sine');
        break;
      case 'tick': {
        // Rate-limited so dragging a slider sounds like a soft ratchet, not a buzz.
        if (ctx.currentTime - this.lastTick < 0.045) return;
        this.lastTick = ctx.currentTime;
        this.blip(t, 1400, 1500, 0.025, 0.06, 'sine');
        break;
      }
      case 'open':
        this.whoosh(t, 0.22, 600, 2400, 0.12);
        this.blip(t + 0.05, 600, 900, 0.1, 0.12, 'sine');
        break;
      case 'close':
        this.whoosh(t, 0.18, 2200, 500, 0.1);
        this.blip(t + 0.02, 700, 480, 0.08, 0.12, 'sine');
        break;
    }
  }

  /**
   * Juicy pickup: a pitched "bloop" plus a soft sparkle. `tier` (0..5) raises the pitch for
   * more valuable fruit; a little random detune keeps repeated pickups from sounding robotic.
   */
  collect(tier: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.sfxVolume <= 0.001) return;
    const t = ctx.currentTime + 0.005;
    const base = 440 * Math.pow(2, (tier * 2 + (Math.random() - 0.5) * 0.6) / 12);
    this.blip(t, base * 0.75, base * 1.5, 0.11, 0.2, 'sine');
    this.blip(t + 0.02, base * 2, base * 2.6, 0.06, 0.06, 'triangle');
    this.blip(t + 0.07, base * 3, base * 3.3, 0.08, 0.035, 'sine');
  }

  playGame(sound: GameSound): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.sfxVolume <= 0.001) return;
    const t = ctx.currentTime + 0.005;
    switch (sound) {
      case 'golden': {
        const notes = [784, 988, 1175, 1568, 1976];
        notes.forEach((f, i) => this.blip(t + i * 0.055, f, f * 1.01, 0.22, 0.09, 'triangle'));
        this.sparkle(t + 0.2);
        break;
      }
      case 'evolve': {
        // Rising swirl, then a bright major chord.
        this.whoosh(t, 0.55, 400, 3200, 0.1);
        for (let i = 0; i < 6; i++) this.blip(t + i * 0.06, 330 * Math.pow(2, i / 5), 330 * Math.pow(2, (i + 1) / 5), 0.09, 0.07, 'sine');
        for (const f of [523, 659, 784, 1046]) this.blip(t + 0.45, f, f, 0.6, 0.08, 'triangle');
        this.sparkle(t + 0.5);
        break;
      }
      case 'absorb': {
        // Big cartoon "gulp": a falling bloop, a pop and a sparkle.
        this.blip(t, 520, 140, 0.22, 0.24, 'sine');
        this.blip(t + 0.12, 300, 900, 0.08, 0.12, 'triangle');
        this.sparkle(t + 0.16);
        break;
      }
      case 'absorbed': {
        // Gentle descending "boop-boop" (no harsh failure sound).
        this.blip(t, 440, 330, 0.16, 0.16, 'triangle');
        this.blip(t + 0.16, 330, 247, 0.22, 0.14, 'triangle');
        break;
      }
      case 'powerup': {
        this.whoosh(t, 0.25, 900, 3600, 0.07);
        [659, 880, 1175].forEach((f, i) => this.blip(t + i * 0.06, f, f * 1.02, 0.16, 0.1, 'sine'));
        break;
      }
      case 'dash': {
        // A quick airy swish with a little upward chirp.
        this.whoosh(t, 0.22, 700, 2800, 0.09);
        this.blip(t + 0.02, 520, 1040, 0.12, 0.05, 'triangle');
        break;
      }
      case 'crownSpawn': {
        // Bell-like announcement.
        for (const [f, d] of [
          [784, 0],
          [1175, 0.18],
          [1568, 0.36],
        ] as const) {
          this.blip(t + d, f, f, 0.9, 0.08, 'sine');
          this.blip(t + d, f * 2.01, f * 2.01, 0.5, 0.025, 'sine');
        }
        this.sparkle(t + 0.4);
        break;
      }
      case 'crownCapture': {
        for (const f of [523, 659, 784, 1046]) this.blip(t, f, f, 0.5, 0.07, 'triangle');
        this.sparkle(t + 0.1);
        break;
      }
      case 'crownSteal': {
        this.whoosh(t, 0.3, 2400, 500, 0.1);
        this.blip(t + 0.15, 392, 784, 0.25, 0.12, 'triangle');
        break;
      }
      case 'crownLost': {
        this.blip(t, 587, 392, 0.3, 0.14, 'triangle');
        break;
      }
      case 'defenseTick': {
        this.blip(t, 1320, 1320, 0.06, 0.08, 'sine');
        break;
      }
      case 'countdown': {
        this.blip(t, 660, 660, 0.14, 0.14, 'triangle');
        break;
      }
      case 'go': {
        this.blip(t, 880, 1320, 0.3, 0.16, 'triangle');
        this.sparkle(t + 0.08);
        break;
      }
      case 'victory': {
        // Non-melodic cheer (the melody is the music sting): a bright swell and sparkles.
        this.whoosh(t, 0.9, 500, 4000, 0.08);
        this.sparkle(t + 0.3);
        this.sparkle(t + 0.6);
        this.sparkle(t + 0.95);
        break;
      }
      case 'defeat': {
        // A single soft "boop"; the defeat music carries the (hopeful) phrase.
        this.blip(t, 392, 330, 0.3, 0.1, 'triangle');
        break;
      }
      case 'firework': {
        // Pop, then a short glittering crackle.
        this.whoosh(t, 0.18, 1800, 300, 0.12);
        for (let i = 0; i < 6; i++) {
          const f = 2500 + Math.random() * 2500;
          this.blip(t + 0.12 + Math.random() * 0.35, f, f, 0.04, 0.012, 'sine');
        }
        break;
      }
      case 'coin': {
        // Tiny bright clink, throttled so a fast count-up stays pleasant.
        if (t - this.lastCoin < 0.045) break;
        this.lastCoin = t;
        const f = 1900 + Math.random() * 300;
        this.blip(t, f, f * 1.02, 0.07, 0.035, 'triangle');
        this.blip(t + 0.012, f * 1.5, f * 1.5, 0.05, 0.015, 'sine');
        break;
      }
      case 'purchase': {
        // Coins pour out, then a sparkling unlock chord.
        for (let i = 0; i < 7; i++) this.blip(t + i * 0.04, 1700 + i * 120, 1800 + i * 140, 0.08, 0.04, 'triangle');
        this.whoosh(t + 0.2, 0.35, 600, 3000, 0.06);
        for (const f of [659, 831, 988, 1319]) this.blip(t + 0.32, f, f, 0.7, 0.06, 'sine');
        this.sparkle(t + 0.4);
        this.sparkle(t + 0.65);
        break;
      }
      case 'equip': {
        // Soft "pop" plus a rising swish.
        this.blip(t, 300, 620, 0.12, 0.16, 'sine');
        this.blip(t + 0.06, 880, 1320, 0.12, 0.06, 'triangle');
        break;
      }
      case 'achievement': {
        // Short bright fanfare: up-arpeggio, then a held chord with sparkles.
        [784, 988, 1175, 1568].forEach((f, i) => this.blip(t + i * 0.08, f, f, 0.32, 0.08, 'triangle'));
        for (const f of [784, 988, 1175]) this.blip(t + 0.36, f, f, 0.9, 0.05, 'sine');
        this.sparkle(t + 0.4);
        break;
      }
      case 'deny': {
        // Gentle two-note "nope" (never harsh).
        this.blip(t, 392, 370, 0.12, 0.12, 'triangle');
        this.blip(t + 0.12, 330, 311, 0.16, 0.1, 'triangle');
        break;
      }
      case 'royal': {
        // Short fanfare: brassy saw through a low-pass, G–C–E–G, then a held C major chord.
        const ctx2 = ctx;
        const lp = ctx2.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        lp.connect(this.sfxBus);
        const note = (time: number, f: number, dur: number, gain: number) => {
          const o = ctx2.createOscillator();
          const g = ctx2.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f, time);
          g.gain.setValueAtTime(0.0001, time);
          g.gain.exponentialRampToValueAtTime(gain, time + 0.03);
          g.gain.setValueAtTime(gain, time + dur * 0.7);
          g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
          o.connect(g).connect(lp);
          o.start(time);
          o.stop(time + dur + 0.05);
          o.onended = () => g.disconnect();
        };
        [392, 523, 659, 784].forEach((f, i) => note(t + i * 0.13, f, 0.16, 0.05));
        for (const f of [523, 659, 784, 1046]) note(t + 0.55, f, 1.1, 0.035);
        window.setTimeout(() => lp.disconnect(), 2500);
        this.sparkle(t + 0.6);
        this.sparkle(t + 0.9);
        break;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicVolume;
      this.musicBus.connect(this.master);
      this.ctx = ctx;
      this.music = new MusicPlayer(ctx, this.musicBus);
      if (this.wantedTrack) this.music.play(this.wantedTrack, 2);
    } catch {
      return null;
    }
    return this.ctx;
  }

  /** A short pitched note with a soft attack and exponential release. */
  private blip(t: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => env.disconnect();
  }

  private sparkle(t: number): void {
    for (let i = 0; i < 4; i++) this.blip(t + i * 0.05, 1800 + i * 380, 2400 + i * 420, 0.08, 0.035, 'sine');
  }

  /** Filtered noise sweep. */
  private whoosh(t: number, dur: number, fromHz: number, toHz: number, gain: number): void {
    const ctx = this.ctx!;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(fromHz, t);
    filter.frequency.exponentialRampToValueAtTime(toHz, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(env).connect(this.sfxBus!);
    src.start(t);
    src.onended = () => env.disconnect();
  }
}
