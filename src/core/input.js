// Keyboard + mouse state with per-frame edge detection.
// The browser layer (main.js) forwards DOM events here; the headless
// renderer drives the same methods directly.
//
// Bindings are rebindable from the Settings -> Controls page and persist in
// localStorage. Each action holds an ordered list of codes; the first entry
// is the primary binding shown in the UI. Mouse buttons use the pseudo-codes
// 'MouseLeft' / 'MouseRight' so they flow through the same isDown/pressed/
// released checks as keyboard keys.

import { VIEW_W, VIEW_H } from './constants.js';

const DEFAULT_BIND = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  roll: ['KeyC'],
  attack: ['KeyJ', 'MouseLeft'],
  bow: ['KeyK', 'MouseRight'],
  special: ['ControlLeft', 'ControlRight'],
  interact: ['KeyE'],
  respawn: ['KeyR'],
  mute: ['KeyM'],
  help: ['KeyH'],
  pause: ['Escape', 'KeyP'],
  settings: ['Tab'],
  confirm: ['Enter', 'Space'],
};

export const BIND = Object.fromEntries(
  Object.entries(DEFAULT_BIND).map(([a, codes]) => [a, [...codes]]),
);

export const BINDABLE_ACTIONS = [
  'left', 'right', 'up', 'down',
  'jump', 'sprint', 'roll', 'attack', 'bow', 'special',
  'interact', 'respawn', 'mute', 'help', 'pause', 'settings', 'confirm',
];

export const ACTION_LABELS = {
  left: 'Move left',
  right: 'Move right',
  up: 'Up · aim up',
  down: 'Down · aim down',
  jump: 'Jump',
  sprint: 'Sprint',
  roll: 'Roll',
  attack: 'Sword',
  bow: 'Bow (hold)',
  special: 'Spin attack',
  interact: 'Interact',
  respawn: 'Rise again',
  mute: 'Mute',
  help: 'Hints',
  pause: 'Pause menu',
  settings: 'Settings',
  confirm: 'Confirm',
};

const STORAGE_KEY = 'grave-of-eternity-bindings-v1';

export function formatCode(code) {
  if (!code) return '—';
  const special = {
    MouseLeft: 'LMB', MouseRight: 'RMB',
    Space: 'Space', Escape: 'Esc',
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    ShiftLeft: 'Shift', ShiftRight: 'Shift',
    ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
    AltLeft: 'Alt', AltRight: 'Alt',
    Enter: 'Enter', Tab: 'Tab', Backspace: '⌫',
    CapsLock: 'Caps', Minus: '-', Equal: '=',
    BracketLeft: '[', BracketRight: ']',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
    Slash: '/', Backslash: '\\', Backquote: '`',
  };
  if (special[code]) return special[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  return code;
}

export function primaryBinding(action) {
  const codes = BIND[action];
  return codes && codes.length ? formatCode(codes[0]) : '—';
}

export function formatBinding(action) {
  const codes = BIND[action] || [];
  return codes.slice(0, 2).map(formatCode).join(' / ') || '—';
}

export function setBinding(action, code) {
  if (!BIND[action] || !code) return false;
  // A code can only drive one action: steal it from wherever it was.
  for (const a of Object.keys(BIND)) {
    BIND[a] = BIND[a].filter(c => c !== code);
  }
  BIND[action].unshift(code);
  BIND[action] = [...new Set(BIND[action])];
  saveBindings();
  return true;
}

export function resetBindings() {
  for (const [a, codes] of Object.entries(DEFAULT_BIND)) BIND[a] = [...codes];
  saveBindings();
}

export function saveBindings() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(BIND));
    }
  } catch (e) { /* storage unavailable (headless / private mode) */ }
}

export function loadBindings() {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    for (const a of Object.keys(DEFAULT_BIND)) {
      const v = parsed[a];
      if (Array.isArray(v)) {
        const codes = v.filter(c => typeof c === 'string' && c).slice(0, 4);
        if (codes.length) BIND[a] = [...new Set(codes)];
      }
    }
  } catch (e) { /* corrupted save: keep defaults */ }
}

export class Input {
  constructor() {
    loadBindings();
    this.down = new Set();
    this.edge = new Set();
    this.mouse = { x: VIEW_W / 2, y: VIEW_H / 2, left: false, right: false };
    this.medge = new Set();
    this.rel = new Set();
    this.mrel = new Set();
    this.anyKey = false;
    this._view = null;
    this.captureAction = null; // action currently waiting for a new binding
    this.captured = null;      // {type:'key'|'mouse', code} once pressed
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
      let captured = false;
      if (e.button === 0) captured = this._mouseBtn('left', true);
      if (e.button === 2) captured = this._mouseBtn('right', true);
      if (!captured) this.anyKey = true;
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

  // Returns true when the press was consumed as a binding capture.
  _mouseBtn(btn, isDown) {
    const code = btn === 'left' ? 'MouseLeft' : 'MouseRight';
    if (isDown && this.captureAction) {
      this.captured = { type: 'mouse', button: btn, code };
      this.captureAction = null;
      this.mouse[btn] = true;
      return true;
    }
    if (isDown && !this.mouse[btn]) {
      this.medge.add(btn);
      this.down.add(code);
      this.edge.add(code);
    }
    if (!isDown && this.mouse[btn]) {
      this.mrel.add(btn);
      this.rel.add(code);
      this.down.delete(code);
    }
    this.mouse[btn] = isDown;
    return false;
  }

  // Begin listening for the next key/mouse press as `action`'s binding.
  beginCapture(action) {
    this.captureAction = action;
    this.captured = null;
  }

  cancelCapture() {
    this.captureAction = null;
    this.captured = null;
  }

  takeCapture() {
    const c = this.captured;
    this.captured = null;
    return c;
  }

  keyDown(code) {
    if (this.captureAction) {
      this.captured = { type: 'key', code };
      this.captureAction = null;
      return;
    }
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
    this.captureAction = null;
    this.captured = null;
  }

  isDown(action) {
    const codes = BIND[action];
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) if (this.down.has(codes[i])) return true;
    return false;
  }

  pressed(action) {
    const codes = BIND[action];
    if (!codes) return false;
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

  bowHeld() { return this.isDown('bow'); }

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
