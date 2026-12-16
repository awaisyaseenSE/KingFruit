/** Small math helpers shared across systems. All framerate-independent. */

export const TAU = Math.PI * 2;

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Exponential damping toward a target. `lambda` ~ responsiveness (1/s). */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Shortest signed angular difference b - a, in (-PI, PI]. */
export const angleDelta = (a: number, b: number): number => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

export const dampAngle = (current: number, target: number, lambda: number, dt: number): number =>
  current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt));

/** Polynomial smooth minimum (used by the pond signed-distance field). */
export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/**
 * Critically-damped-ish spring integrator used for jelly squash, stem wobble, etc.
 * Mutates and returns the state object.
 */
export interface Spring {
  value: number;
  velocity: number;
}

export const stepSpring = (
  s: Spring,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): Spring => {
  // Sub-step for stability at low framerates.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const force = (target - s.value) * stiffness - s.velocity * damping;
    s.velocity += force * h;
    s.value += s.velocity * h;
  }
  return s;
};
