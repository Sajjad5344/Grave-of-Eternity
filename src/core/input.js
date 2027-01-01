// Keyboard + mouse state with per-frame edge detection.
// The browser layer (main.js) forwards DOM events here; the headless
// renderer drives the same methods directly.

import { VIEW_W, VIEW_H } from './constants.js';

export const BIND = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  roll: ['KeyC'],
  attack: ['KeyJ'],
  bow: ['KeyK'],
  interact: ['KeyE'],
  respawn: ['KeyR'],
  mute: ['KeyM'],
  help: ['KeyH'],
  pause: ['Escape', 'KeyP'],
  settings: ['Tab'],
  confirm: ['Enter', 'Space'],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.edge = new Set();
    this.mouse = { x: VIEW_W / 2, y: VIEW_H / 2, left: false, right: false };
    this.medge = new Set();
    this.rel = new Set();
    this.mrel = new Set();
    this.anyKey = false;
    this._view = null;
  }

  attach(view) {
    this._view = view;
    if (typeof window === 'undefined') return; // headless renderer
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keyDown(e.code);
    });
    window.addEventListener('keyup', (e) => this.keyUp(e.code));
    window.addEventListener('blur', () => this.reset());

    view.addEventListener('mousemove', (e) => this._mouseMove(e));
    view.addEventListener('mousedown', (e) => {
      if (e.button === 0) this._mouseBtn('left', true);
      if (e.button === 2) this._mouseBtn('right', true);
      this.anyKey = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this._mouseBtn('left', false);
      if (e.button === 2) this._mouseBtn('right', false);
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _mouseMove(e) {
    const r = this._view.getBoundingClientRect();
    this.mouse.x = (e.clientX - r.left) * (VIEW_W / r.width);
    this.mouse.y = (e.clientY - r.top) * (VIEW_H / r.height);
  }

  _mouseBtn(btn, isDown) {
    if (isDown && !this.mouse[btn]) this.medge.add(btn);
    if (!isDown && this.mouse[btn]) this.mrel.add(btn);
    this.mouse[btn] = isDown;
  }

  keyDown(code) {
    if (!this.down.has(code)) {
      this.down.add(code);
      this.edge.add(code);
    }
    this.anyKey = true;
  }

  keyUp(code) {
    if (this.down.has(code)) {
      this.down.delete(code);
      this.rel.add(code);
    }
  }

  reset() {
    this.down.clear();
    this.edge.clear();
    this.medge.clear();
    this.rel.clear();
    this.mrel.clear();
    this.mouse.left = false;
    this.mouse.right = false;
  }

  isDown(action) {
    const codes = BIND[action];
    for (let i = 0; i < codes.length; i++) if (this.down.has(codes[i])) return true;
    return false;
  }

  pressed(action) {
    const codes = BIND[action];
    for (let i = 0; i < codes.length; i++) if (this.edge.has(codes[i])) return true;
    return false;
  }

  mousePressed(btn) { return this.medge.has(btn); }

  // True on the frame a binding was released (for draw-and-release bows).
  released(action) {
    const codes = BIND[action];
    if (codes) for (let i = 0; i < codes.length; i++) if (this.rel.has(codes[i])) return true;
    return false;
  }

  mouseReleased(btn) { return this.mrel.has(btn); }

  bowHeld() { return this.isDown('bow') || this.mouse.right; }

  axis() {
    let a = 0;
    if (this.isDown('left')) a -= 1;
    if (this.isDown('right')) a += 1;
    return a;
  }

  endFrame() {
    this.edge.clear();
    this.medge.clear();
    this.rel.clear();
    this.mrel.clear();
  }
}
