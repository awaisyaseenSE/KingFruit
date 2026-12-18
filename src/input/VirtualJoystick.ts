/**
 * Floating virtual joystick for touch devices. Touching anywhere in the left half of the
 * screen re-centres the joystick under the thumb; the resting position is shown bottom-left.
 *
 * Phase 6: the stick follows the thumb when it slides past the rim (no need to lift the thumb to
 * change direction), the radius scales with the screen, and the dead zone is smaller for a
 * quicker response.
 */
export class VirtualJoystick {
  readonly element: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private pointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private radius = 56;
  /** Output: x = right, y = forward (screen up). Magnitude 0..1. */
  readonly value = { x: 0, y: 0 };

  constructor(private readonly zone: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'joystick';
    this.element.innerHTML = '<div class="joystick__ring"></div><div class="joystick__knob"></div>';
    this.knob = this.element.querySelector('.joystick__knob') as HTMLDivElement;
    zone.appendChild(this.element);

    zone.addEventListener('pointerdown', this.onDown, { passive: false });
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  get active(): boolean {
    return this.pointerId !== null;
  }

  private onDown = (e: PointerEvent): void => {
    if (this.pointerId !== null || e.pointerType === 'mouse') return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    const rect = this.zone.getBoundingClientRect();
    // Thumb travel scales with the screen (small phones to tablets).
    this.radius = Math.round(Math.min(72, Math.max(48, Math.min(window.innerWidth, window.innerHeight) * 0.13)));
    this.element.style.setProperty('--joy-r', `${this.radius}px`);
    this.originX = e.clientX - rect.left;
    this.originY = e.clientY - rect.top;
    this.element.classList.add('is-active');
    this.element.style.left = `${this.originX}px`;
    this.element.style.top = `${this.originY}px`;
    this.update(e.clientX - rect.left, e.clientY - rect.top);
  };

  private onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();
    const rect = this.zone.getBoundingClientRect();
    this.update(e.clientX - rect.left, e.clientY - rect.top);
  };

  private onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.release();
  };

  /** Let go of the stick (pointer up, or when gameplay input is disabled). */
  release(): void {
    this.pointerId = null;
    this.value.x = 0;
    this.value.y = 0;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.element.classList.remove('is-active');
    this.element.style.left = '';
    this.element.style.top = '';
  }

  private update(x: number, y: number): void {
    let dx = x - this.originX;
    let dy = y - this.originY;
    let len = Math.hypot(dx, dy);
    if (len > this.radius) {
      // Follow: drag the base along behind the thumb.
      const over = len - this.radius;
      this.originX += (dx / len) * over;
      this.originY += (dy / len) * over;
      this.element.style.left = `${this.originX}px`;
      this.element.style.top = `${this.originY}px`;
      dx = (dx / len) * this.radius;
      dy = (dy / len) * this.radius;
      len = this.radius;
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    // Small dead zone, then a soft response curve for precise slow walking.
    const mag = Math.min(1, len / this.radius);
    const shaped = mag < 0.08 ? 0 : (mag - 0.08) / 0.92;
    const k = len > 0 ? shaped / Math.min(1, len / this.radius) : 0;
    this.value.x = (dx / this.radius) * k;
    this.value.y = (-dy / this.radius) * k;
  }
}
