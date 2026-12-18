import { isTouchDevice } from '../core/Quality';
import { glyph } from '../ui/art/icons';
import { VirtualJoystick } from './VirtualJoystick';

/**
 * Unified input: keyboard (WASD / arrows / Space hop / Shift dash), floating touch joystick,
 * touch Hop and Dash buttons, and camera orbit (mouse drag, touch drag on the right half, Q/E keys, wheel/pinch zoom).
 */
export class Input {
  private readonly keys = new Set<string>();
  private jumpQueued = false;
  private dashQueued = false;
  /** The touch Dash button (null on keyboard devices); the HUD draws its cooldown ring. */
  readonly dashButton: HTMLButtonElement | null = null;
  private readonly joystick: VirtualJoystick | null = null;
  /** Accumulated camera orbit (radians) and zoom deltas, consumed each frame. */
  private orbitDelta = 0;
  private pitchDelta = 0;
  private zoomDelta = 0;
  private dragId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private readonly pinch = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  /** True once the player has used any movement control (used to fade hints). */
  hasMoved = false;
  readonly touch: boolean;
  /**
   * Gameplay input is only read while playing. When disabled (menus, pause, transitions)
   * movement, hop and camera input are ignored and nothing accumulates.
   */
  private enabled = false;
  /** Camera orbit sensitivity multiplier (Settings). */
  sensitivity = 1;
  /** Invert vertical camera drag (Settings). */
  invertY = false;
  /** Called when the player presses Escape or P (pause / back). */
  onPauseKey: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.touch = isTouchDevice();

    window.addEventListener('keydown', (e) => {
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        this.onPauseKey?.();
        if (e.code === 'Escape') e.preventDefault();
        return;
      }
      if (!this.enabled) return;
      if (e.repeat) {
        if (e.code === 'Space') e.preventDefault();
        return;
      }
      this.keys.add(e.code);
      if (e.code === 'Space') {
        this.jumpQueued = true;
        e.preventDefault();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dashQueued = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // Camera orbit by dragging the view (mouse anywhere, touch on the right half).
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType !== 'mouse') {
        this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pinch.size === 2) this.pinchDist = this.currentPinch();
      }
      if (this.dragId !== null) return;
      this.dragId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.pinch.has(e.pointerId)) {
        this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pinch.size === 2) {
          const d = this.currentPinch();
          this.zoomDelta -= (d - this.pinchDist) * 0.03;
          this.pinchDist = d;
          return;
        }
      }
      if (e.pointerId !== this.dragId) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.orbitDelta -= dx * 0.006 * this.sensitivity;
      this.pitchDelta += dy * 0.003 * this.sensitivity * (this.invertY ? -1 : 1);
    });
    const end = (e: PointerEvent) => {
      this.pinch.delete(e.pointerId);
      if (e.pointerId === this.dragId) this.dragId = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.enabled) this.zoomDelta += Math.sign(e.deltaY) * 0.9;
      },
      { passive: false },
    );
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    if (this.touch) {
      const zone = document.createElement('div');
      zone.className = 'touch-zone touch-zone--move';
      uiRoot.appendChild(zone);
      this.joystick = new VirtualJoystick(zone);

      const jump = document.createElement('button');
      jump.className = 'hop-button';
      jump.type = 'button';
      jump.setAttribute('aria-label', 'Hop');
      jump.innerHTML = '<span class="hop-button__icon"></span><span class="hop-button__label">Hop</span>';
      jump.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.jumpQueued = true;
        jump.classList.add('is-pressed');
      });
      const release = () => jump.classList.remove('is-pressed');
      jump.addEventListener('pointerup', release);
      jump.addEventListener('pointercancel', release);
      jump.addEventListener('pointerleave', release);
      uiRoot.appendChild(jump);

      const dash = document.createElement('button');
      dash.className = 'dash-button';
      dash.type = 'button';
      dash.setAttribute('aria-label', 'Dash');
      dash.innerHTML = `<span class="dash-button__ring"></span><span class="dash-button__icon">${glyph('dash')}</span><span class="dash-button__label">Dash</span>`;
      dash.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.dashQueued = true;
        dash.classList.add('is-pressed');
      });
      const releaseDash = () => dash.classList.remove('is-pressed');
      dash.addEventListener('pointerup', releaseDash);
      dash.addEventListener('pointercancel', releaseDash);
      dash.addEventListener('pointerleave', releaseDash);
      uiRoot.appendChild(dash);
      this.dashButton = dash;
    }
  }

  /** Enable or disable gameplay input. Disabling also clears any held state. */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.reset();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Forget held keys, queued hops, camera deltas, drags and the joystick. */
  reset(): void {
    this.keys.clear();
    this.jumpQueued = false;
    this.dashQueued = false;
    this.orbitDelta = 0;
    this.pitchDelta = 0;
    this.zoomDelta = 0;
    this.dragId = null;
    this.pinch.clear();
    this.joystick?.release();
  }

  private currentPinch(): number {
    const pts = [...this.pinch.values()];
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  /** Screen-relative move vector: x = right, y = forward. Magnitude 0..1. */
  getMove(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    if (this.joystick?.active) {
      x = this.joystick.value.x;
      y = this.joystick.value.y;
    }
    if (Math.hypot(x, y) > 0.1) this.hasMoved = true;
    return { x, y };
  }

  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    if (j) this.hasMoved = true;
    return j;
  }

  /** True once per Dash press (Shift or the touch Dash button). */
  consumeDash(): boolean {
    const d = this.dashQueued;
    this.dashQueued = false;
    return d;
  }

  /** Camera input since last frame: yaw (rad), pitch (rad), zoom (metres). */
  consumeCamera(dt: number): { yaw: number; pitch: number; zoom: number } {
    let yaw = this.orbitDelta;
    if (this.keys.has('KeyQ')) yaw += 1.8 * dt * this.sensitivity;
    if (this.keys.has('KeyE')) yaw -= 1.8 * dt * this.sensitivity;
    const out = { yaw, pitch: this.pitchDelta, zoom: this.zoomDelta };
    this.orbitDelta = 0;
    this.pitchDelta = 0;
    this.zoomDelta = 0;
    return out;
  }
}
