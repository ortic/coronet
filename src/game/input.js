// Keyboard, gamepad and touch, merged into one set of driving controls.

const HOLD = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  horn: ['KeyH'],
  lookBack: ['KeyB'],
};
const TAP = {
  camera: ['KeyC'],
  reset: ['KeyR'],
  pause: ['Escape', 'KeyP'],
  lights: ['KeyL'],
  mute: ['KeyM'],
  hud: ['KeyU'],
  confirm: ['Enter'],
};
const USED = new Set([...Object.values(HOLD).flat(), ...Object.values(TAP).flat()]);

export class Input {
  constructor() {
    this.down = new Set();
    this.taps = new Set();
    this.touch = { left: 0, right: 0, throttle: 0, brake: 0, handbrake: 0 };
    this.touchUsed = false;
    this.padButtons = [];
    this.look = { x: 0, y: 0 }; // right stick
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (!USED.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      for (const [name, codes] of Object.entries(TAP)) if (codes.includes(e.code)) this.taps.add(name);
      this.anyKey = true;
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  /** Wire up on-screen buttons: elements with data-hold="left|right|throttle|brake|handbrake" or data-tap="camera|…". */
  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-hold]')) {
      const name = el.dataset.hold;
      const set = (v) => (e) => {
        e.preventDefault();
        this.touch[name] = v;
        el.classList.toggle('on', v > 0);
        this.touchUsed = true;
        if (v) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* not all browsers */
          }
        }
      };
      el.addEventListener('pointerdown', set(1));
      el.addEventListener('pointerup', set(0));
      el.addEventListener('pointercancel', set(0));
      el.addEventListener('lostpointercapture', set(0));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    for (const el of root.querySelectorAll('[data-tap]')) {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.taps.add(el.dataset.tap);
        el.blur();
      });
    }
  }

  held(name) {
    return HOLD[name].some((c) => this.down.has(c));
  }

  /** True once per press. */
  tapped(name) {
    if (this.taps.has(name)) {
      this.taps.delete(name);
      return true;
    }
    return false;
  }

  /** Read everything; call once a frame. Returns the controls for the car. */
  read() {
    const c = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false, horn: false, lookBack: false };
    if (this.held('throttle')) c.throttle = 1;
    if (this.held('brake')) c.brake = 1;
    if (this.held('left')) c.steer += 1;
    if (this.held('right')) c.steer -= 1;
    if (this.held('handbrake')) c.handbrake = 1;
    c.horn = this.held('horn');
    c.lookBack = this.held('lookBack');

    const t = this.touch;
    c.throttle = Math.max(c.throttle, t.throttle);
    c.brake = Math.max(c.brake, t.brake);
    c.handbrake = Math.max(c.handbrake, t.handbrake);
    if (t.left) c.steer += 1;
    if (t.right) c.steer -= 1;

    // gamepad (standard layout)
    this.look.x = this.look.y = 0;
    // inside some frames the browser refuses gamepads outright; then there simply are none
    let pads = [];
    if (!this.noPads && navigator.getGamepads) {
      try {
        pads = navigator.getGamepads() || [];
      } catch {
        this.noPads = true;
      }
    }
    for (const p of pads) {
      if (!p || !p.connected || p.buttons.length < 10) continue;
      const dead = (v, d = 0.1) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
      const sx = dead(p.axes[0] || 0);
      const rt = p.buttons[7] ? p.buttons[7].value : 0;
      const lt = p.buttons[6] ? p.buttons[6].value : 0;
      if (sx !== 0 || rt > 0.02 || lt > 0.02) {
        c.analog = true;
        // finer control near the middle
        c.steer = -Math.sign(sx) * Math.abs(sx) ** 1.6;
        c.throttle = Math.max(c.throttle, rt);
        c.brake = Math.max(c.brake, lt);
      }
      if (p.buttons[0].pressed) c.handbrake = 1;
      if (p.buttons[1].pressed) c.lookBack = true;
      if (p.buttons[10] && p.buttons[10].pressed) c.horn = true;
      this.look.x = dead(p.axes[2] || 0, 0.15);
      this.look.y = dead(p.axes[3] || 0, 0.15);
      const taps = { 3: 'camera', 2: 'reset', 9: 'pause', 12: 'lights' };
      for (const [i, name] of Object.entries(taps)) {
        const pressed = !!(p.buttons[i] && p.buttons[i].pressed);
        if (pressed && !this.padButtons[i]) this.taps.add(name);
        this.padButtons[i] = pressed;
      }
      if (p.buttons[0].pressed && !this.padA) this.taps.add('confirm');
      this.padA = p.buttons[0].pressed;
      break;
    }
    c.steer = Math.max(-1, Math.min(1, c.steer));
    return c;
  }
}
