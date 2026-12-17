import { MAX_STAGE } from './Evolution';

/**
 * Timeline of one evolution, driven by game time (so it freezes when paused).
 *
 *   anticipation  the fruit squashes, wobbles and glows while sparkles spiral in
 *   swap          pop: the next fruit springs out of a sparkle burst (`onSwap`)
 *   settle        the glow fades; for the King, the crown drops and the cape unfurls
 *
 * Normal: 0.6 s + 0.7 s (King 1.6 s). Reduce Motion: 0.25 s + 0.45 s (King 0.9 s), no shake.
 * The player keeps control throughout (movement is only slowed during anticipation).
 */
export interface EvolutionFrame {
  /** 0..1 anticipation shake. */
  shake: number;
  /** 0..1 glow intensity. */
  glow: number;
  /** 0..1 charge (sparkle swirl) strength; 0 after the swap. */
  charge: number;
  /** Movement speed multiplier. */
  speed: number;
  /** King only: regalia reveal 0..1 after the swap (-1 when not applicable). */
  reveal: number;
}

export class EvolutionSequence {
  active = false;
  from = 0;
  to = 0;
  private t = 0;
  private swapAt = 0.6;
  private end = 1.3;
  private swapped = false;
  private reduceMotion = false;
  readonly frame: EvolutionFrame = { shake: 0, glow: 0, charge: 0, speed: 1, reveal: -1 };

  /** Called once at the swap moment with the new stage index. */
  onSwap: ((to: number) => void) | null = null;
  /** Called when the sequence finishes. */
  onEnd: ((to: number) => void) | null = null;

  start(from: number, to: number, reduceMotion: boolean): void {
    this.active = true;
    this.from = from;
    this.to = to;
    this.t = 0;
    this.swapped = false;
    this.reduceMotion = reduceMotion;
    const king = to === MAX_STAGE;
    this.swapAt = reduceMotion ? 0.25 : 0.6;
    this.end = this.swapAt + (king ? (reduceMotion ? 0.9 : 1.6) : reduceMotion ? 0.45 : 0.7);
  }

  cancel(): void {
    this.active = false;
    Object.assign(this.frame, { shake: 0, glow: 0, charge: 0, speed: 1, reveal: -1 });
  }

  update(dt: number): EvolutionFrame {
    const f = this.frame;
    if (!this.active) return f;
    this.t += dt;
    const t = this.t;
    const king = this.to === MAX_STAGE;
    if (t < this.swapAt) {
      const k = t / this.swapAt;
      const e = k * k;
      f.shake = this.reduceMotion ? 0 : e;
      f.glow = 0.25 + e * 0.75;
      f.charge = k;
      f.speed = 0.35;
      f.reveal = -1;
    } else {
      if (!this.swapped) {
        this.swapped = true;
        this.onSwap?.(this.to);
      }
      const k = Math.min(1, (t - this.swapAt) / (this.end - this.swapAt));
      f.shake = 0;
      f.glow = (1 - k) * (1 - k);
      f.charge = 0;
      f.speed = 1;
      f.reveal = king ? Math.min(1, k * 1.25) : -1;
    }
    if (t >= this.end) {
      this.active = false;
      Object.assign(f, { shake: 0, glow: 0, charge: 0, speed: 1, reveal: -1 });
      this.onEnd?.(this.to);
    }
    return f;
  }
}
