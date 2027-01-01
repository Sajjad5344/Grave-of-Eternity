// Game orchestration: state machine, world update, and the render pipeline
// (parallax -> level -> actors -> lighting -> fog -> grain -> HUD).

import { VIEW_W, VIEW_H } from '../core/constants.js';
import { makeCanvas, getCtx, clamp, lerp, TAU, withAlpha } from '../core/gfx.js';
import { RNG } from '../core/rng.js';
import { Input, setBinding, resetBindings, formatCode, ACTION_LABELS } from '../core/input.js';
import { Camera } from '../core/camera.js';
import { Particles } from '../core/particles.js';
import { Lighting } from '../core/lighting.js';
import { Parallax } from '../core/parallax.js';
import { drawFlame } from '../core/sprites.js';
import { C } from '../core/theme.js';
import * as K from '../core/constants.js';
import { Level } from './level.js';
import { Player } from './player.js';
import { Effigy } from './effigy.js';
import { HUD } from './hud.js';
import { AudioBus } from './audio.js';

export class Game {
  constructor(view) {
    this.view = view;
    this.ctx = getCtx(view);
    // The zoomed world pass scales the pre-rendered level: smoothing keeps
    // texels from turning into harsh blocks at the larger render size.
    this.ctx.imageSmoothingEnabled = true;
    this.input = new Input();
    this.input.attach(view);

    this.rng = new RNG(20270101);
    this.level = new Level(this.rng);
    this.parallax = new Parallax(VIEW_W, VIEW_H, this.rng);
    this.particles = new Particles();
    this.ash = new Particles(220);
    this.lighting = new Lighting(VIEW_W, VIEW_H);
    this.camera = new Camera(VIEW_W, VIEW_H);
    this.camera.minX = 0;
    this.camera.minY = 0;
    this.camera.maxX = this.level.W * 16;
    this.camera.maxY = this.level.H * 16;

    this.player = new Player(this);
    this.camera.snap(this.player.x, this.player.y - 8);

    this.effigies = this.level.effigies.map(e => new Effigy(e.x, e.y, this.level.dec.effigy));
    this.arrows = [];
    this.slashes = [];

    this.settings = { sound: true, quality: 'high', grain: true, shake: true, help: true };
    this.menuSel = 0;
    this.settingsReturn = 'pause';
    this.settingsPage = 'main'; // 'main' | 'controls'
    this.rebinding = null;      // action id waiting for a new key/button
    this.camera.shakeEnabled = true;
    this.crows = [];
    this.crowT = 4;

    this.hud = new HUD(this);
    this.audio = new AudioBus();

    this.state = 'title';
    this.time = 0;
    this.fade = 1;
    this.deathT = 0;
    this.resting = null;
    this.respawnPoint = { x: this.level.spawnPx.x, y: this.level.spawnPx.y };
    this.prompt = null;

    this.ashT = 0;
    this.moteT = 0;
    this.emberT = 0;
    this.smokeT = 0;

    this.vignette = this.makeVignette();
    this.grain = this.makeGrain();
    this.fog = [];
    for (let i = 0; i < 24; i++) {
      this.fog.push({
        x: this.rng.range(0, this.level.W * 16),
        y: this.rng.range(330, 515),
        r: this.rng.range(52, 135),
        sp: this.rng.range(0.12, 0.45),
        seed: this.rng.range(0, 100),
        a: this.rng.range(0.055, 0.11),
      });
    }
  }

  // ------------------------------------------------------------- utils ---

  mouseWorld() {
    const z = this.camera.zoom;
    return {
      x: this.camera.left + this.input.mouse.x / z,
      y: this.camera.top + this.input.mouse.y / z,
    };
  }

  spawnSlash(player) {
    const an = player.attackAngles();
    const spec = typeof player.attackSpec === 'function' ? player.attackSpec() : null;
    this.slashes.push({
      x: player.x, y: player.my, dir: player.facing,
      a0: an.a0, a1: an.a1, r: an.r, t: 0,
      dur: spec ? spec.active + 0.06 : 0.17,
      atkDir: player.atkDir,
      kind: player.atkKind || 'light',
    });
  }

  // Breakable ground props (candles): sword/arrows smash them, light dies.
  breakDecorAt(px, py) {
    for (const it of this.level.decor) {
      if (!it.breakable || it.broken || !it.img) continue;
      const half = it.img.width / 2 + 3;
      if (Math.abs(px - it.px) < half && py > it.py - it.img.height - 3 && py < it.py + 3) {
        this.breakDecor(it);
        return true;
      }
    }
    return false;
  }

  breakDecor(it) {
    it.broken = true;
    this.level.lights = this.level.lights.filter(l => l.ref !== it);
    this.particles.burst(it.px, it.py - 6, 10, {
      speed: 42, life: 0.7, size: 1.5, color: '#e8dcc0', g: 240, spread: Math.PI * 2,
    });
    this.particles.burst(it.px, it.py - 8, 6, {
      speed: 30, life: 0.5, size: 1.4, color: '#8a6a4a', g: 200, spread: Math.PI * 2,
    });
    this.audio.breakProp();
    this.camera.shake(0.08);
  }

  onEffigyHit(e, kind, dir) {
    const chips = kind === 'bow' ? 8 : kind === 'heavy' ? 20 : kind === 'spin' ? 15 : kind === 'dash' ? 16 : 12;
    this.particles.burst(e.x, e.y - 16, chips, {
      speed: 40, life: 0.7, size: 1.6, color: '#6a4c2e', g: 220, spread: TAU,
    });
    this.particles.burst(e.x, e.y - 16, 5, {
      speed: 60, life: 0.3, size: 1.2, color: '#d8cdb0', g: 100, spread: TAU, glow: true,
    });
    this.audio.knock();
    this.camera.shake(kind === 'heavy' ? 0.22 : kind === 'spin' ? 0.14 : 0.09);
  }

  onPlayerDeath() {
    this.state = 'dead';
    this.deathT = 0;
    this.audio.door();
  }

  respawn() {
    this.player.reset(this.respawnPoint.x, this.respawnPoint.y);
    this.arrows.length = 0;
    this.slashes.length = 0;
    this.camera.snap(this.player.x, this.player.y - 8);
    this.state = 'play';
    this.fade = 1;
    this.hud.toast('You rise again.');
  }

  startRest(altar) {
    const p = this.player;
    // No teleporting onto the bench: the Penitent first walks to the seat
    // point in front of the shrine, then sits down and mends.
    this.resting = {
      phase: 'walk', t: 0, altar, healed: false,
      targetX: altar.x - 22, targetY: altar.y,
      hp0: p.hp, st0: p.st, ar0: p.arrows,
    };
    p.vx = 0; p.vy = 0;
    p.sitting = false;
    p.drawing = false;
    p.action = null;
    this.prompt = null;
    this.audio.ui();
  }

  endRest() {
    this.player.sitting = false;
    this.player.swordDrawn = 0;
    this.player.sheathing = false;
    this.player.atkHeld = false;
    this.player.atkCharge = 0;
    this.player.atkCharged = false;
    this.resting = null;
  }

  // ------------------------------------------------------------- update ---

  step(dt) {
    this.time += dt;

    if (this.input.pressed('mute')) {
      const m = this.audio.toggleMute();
      this.settings.sound = !m;
      this.hud.toast(m ? 'Sound off' : 'Sound on', 1.2);
    }
    if (this.input.pressed('help')) {
      this.settings.help = !this.settings.help;
      this.hud.showHelp = this.settings.help;
    }

    // Occasional background music: only during gameplay, never looped.
    this.audio.musicTick(this.state === 'play');

    switch (this.state) {
      case 'title': {
        // slow pan across the level behind the start menu
        const visW = VIEW_W / this.camera.zoom;
        const span = this.level.W * 16 - visW;
        this.camera.x = visW / 2 + (Math.sin(this.time * 0.045) * 0.5 + 0.5) * span;
        this.camera.y = 335;
        this.fade = Math.max(0, this.fade - dt * 1.1);
        if (this.input.pressed('settings')) {
          this.openSettings('title');
        } else {
          const rows = this.hud.titleRows();
          this.menuSel = clamp(this.menuSel, 0, rows.length - 1);
          this.updateMenu(rows, (id) => this.activateTitle(id),
            { rects: this.hud.titleRects() });
        }
        break;
      }
      case 'play':
        this.updatePlay(dt);
        if (this.input.pressed('settings')) {
          this.openSettings('pause');
        } else if (this.input.pressed('pause')) {
          this.state = 'pause';
          this.menuSel = 0;
          this.audio.ui();
        }
        break;
      case 'pause':
        if (this.input.pressed('pause')) {
          this.state = 'play';
          this.audio.ui();
        } else {
          this.updateMenu(this.hud.pauseRows(), (id) => this.activatePause(id));
        }
        break;
      case 'settings':
        if (this.rebinding) {
          this.updateRebinding();
        } else if (this.input.pressed('pause') && this.settingsPage === 'controls') {
          this.settingsPage = 'main';
          this.menuSel = 5; // back to the Controls row
          this.audio.ui();
        } else if (this.input.pressed('pause')) {
          this.closeSettings();
        } else if (this.settingsPage === 'controls') {
          this.updateControlsMenu(this.hud.settingsRows('controls'), (id) => this.applySetting(id));
        } else {
          this.updateMenu(this.hud.settingsRows(), (id) => this.applySetting(id));
        }
        break;
      case 'dead':
        this.deathT += dt;
        this.particles.update(dt);
        this.ash.update(dt);
        this.camera.update(dt);
        if (this.deathT > 0.8 && this.input.pressed('respawn')) this.respawn();
        break;
    }

    this.input.endFrame();
  }

  openSettings(ret) {
    this.settingsReturn = ret;
    this.state = 'settings';
    this.settingsPage = 'main';
    this.rebinding = null;
    this.input.cancelCapture();
    this.menuSel = 0;
    this.audio.ui();
  }

  closeSettings() {
    this.settingsPage = 'main';
    this.rebinding = null;
    this.input.cancelCapture();
    if (this.settingsReturn === 'title') {
      this.state = 'title';
      this.menuSel = 0; // start menu resets to "Begin the Pilgrimage"
    } else {
      this.state = 'pause';
      this.menuSel = 1;
    }
    this.audio.ui();
  }

  updateMenu(rows, onPick, opts = {}) {
    const inp = this.input;
    if (inp.pressed('up')) { this.menuSel = (this.menuSel + rows.length - 1) % rows.length; this.audio.ui(); }
    if (inp.pressed('down')) { this.menuSel = (this.menuSel + 1) % rows.length; this.audio.ui(); }
    if (inp.mousePressed('left')) {
      const r = this.hud.rowAt(opts.rects || this.hud.menuRects(rows), inp.mouse.x * 480 / VIEW_W, inp.mouse.y * 270 / VIEW_H);
      if (r >= 0) { this.menuSel = r; onPick(rows[r].id); return; }
    }
    if (inp.pressed('confirm') || inp.pressed('interact')) onPick(rows[this.menuSel].id);
  }

  // While rebinding, the next key/mouse press becomes the action's binding
  // (Esc/Backspace cancel, except that Esc may rebind the pause action).
  updateRebinding() {
    const cap = this.input.takeCapture();
    if (!cap || !cap.code) return;
    const action = this.rebinding;
    const cancel = cap.code === 'Backspace' ||
      (cap.code === 'Escape' && action !== 'pause');
    if (cancel) {
      this.hud.toast('Key change cancelled', 1.4);
    } else if (setBinding(action, cap.code)) {
      this.hud.toast(`${ACTION_LABELS[action]} → ${formatCode(cap.code)}`, 1.6);
    }
    this.rebinding = null;
    this.audio.ui();
  }

  // Two-column controls page: W/S move within a column, A/D switch columns.
  updateControlsMenu(rows, onPick) {
    const inp = this.input;
    const cols = 2;
    const rowCount = Math.ceil(rows.length / cols);
    const col = this.menuSel % cols;
    const row = Math.floor(this.menuSel / cols);
    const go = (r, c) => {
      const rr = ((r % rowCount) + rowCount) % rowCount;
      this.menuSel = Math.min(rows.length - 1, rr * cols + c);
      this.audio.ui();
    };
    if (inp.pressed('up')) go(row - 1, col);
    if (inp.pressed('down')) go(row + 1, col);
    if (inp.pressed('left') || inp.pressed('right')) {
      const c = (col + 1) % cols;
      this.menuSel = Math.min(rows.length - 1, row * cols + c);
      this.audio.ui();
    }
    if (inp.mousePressed('left')) {
      const r = this.hud.rowAt(this.hud.menuRects(rows, true), inp.mouse.x * 480 / VIEW_W, inp.mouse.y * 270 / VIEW_H);
      if (r >= 0) { this.menuSel = r; onPick(rows[r].id); return; }
    }
    if (inp.pressed('confirm') || inp.pressed('interact')) onPick(rows[this.menuSel].id);
  }

  activateTitle(id) {
    if (id === 'start') {
      this.state = 'play';
      this.fade = 1;
      this.player.reset(this.level.spawnPx.x, this.level.spawnPx.y);
      this.respawnPoint = { x: this.level.spawnPx.x, y: this.level.spawnPx.y };
      this.camera.snap(this.player.x, this.player.y - 8);
      this.audio.unlock();
      this.audio.ui();
    } else if (id === 'settings') {
      this.openSettings('title');
    }
  }

  activatePause(id) {
    this.audio.ui();
    if (id === 'resume') this.state = 'play';
    else if (id === 'settings') this.openSettings('pause');
    else if (id === 'title') {
      this.state = 'title';
      this.fade = 1;
      this.menuSel = 0;
    }
  }

  applySetting(id) {
    const s = this.settings;
    if (id === 'controls') {
      this.settingsPage = 'controls';
      this.menuSel = 0;
      this.audio.ui();
      return;
    }
    if (id === 'resetKeys') {
      resetBindings();
      this.hud.toast('Controls reset to defaults', 1.6);
      this.audio.ui();
      return;
    }
    if (id && id.startsWith('bind:')) {
      this.rebinding = id.slice(5);
      this.input.beginCapture(this.rebinding);
      this.audio.ui();
      return;
    }
    if (id === 'back') {
      if (this.settingsPage === 'controls') {
        this.settingsPage = 'main';
        this.menuSel = 5;
        this.audio.ui();
        return;
      }
      this.closeSettings();
      return;
    }
    if (id === 'sound') {
      const m = this.audio.toggleMute();
      s.sound = !m;
    } else if (id === 'quality') {
      const order = ['low', 'medium', 'high'];
      s.quality = order[(order.indexOf(s.quality) + 1) % order.length];
    } else if (id === 'grain') {
      s.grain = !s.grain;
    } else if (id === 'shake') {
      s.shake = !s.shake;
      this.camera.shakeEnabled = s.shake;
    } else if (id === 'help') {
      s.help = !s.help;
      this.hud.showHelp = s.help;
    } else if (id === 'fullscreen') {
      try {
        if (typeof document !== 'undefined') {
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else if (this.view.requestFullscreen) this.view.requestFullscreen().catch(() => {});
        }
      } catch (e) { /* headless */ }
    }
    this.audio.ui();
  }

  particleMul() {
    return this.settings.quality === 'low' ? 0.4 : this.settings.quality === 'medium' ? 0.75 : 1;
  }

  grainOn() {
    return this.settings.grain && this.settings.quality !== 'low';
  }

  fogMul() {
    return this.settings.quality === 'low' ? 0.5 : this.settings.quality === 'medium' ? 0.8 : 1.05;
  }

  // Outdoors = outside the crypt hill (rain must never fall indoors).
  outdoorsHere() {
    const x = this.player.x;
    return x < 83 * 16 || x > 107 * 16;
  }

  updatePlay(dt) {
    // seated at a shrine: the Penitent actually sits and mends, in-world
    if (this.resting) {
      const r = this.resting;
      const p = this.player;
      if (r.phase === 'walk') {
        // Walk to the bench seat first; sitting (and healing) begins only
        // once the Penitent actually arrives there.
        const arrived = p.walkToSeat(dt, r.targetX, r.targetY);
        r.t += dt;
        this.particles.update(dt);
        const look = clamp(p.vx * 0.14, -26, 26);
        this.camera.follow(p.x, p.y - 8, dt, look);
        this.camera.update(dt);
        if (arrived) {
          r.phase = 'sit';
          r.t = 0;
          p.x = r.targetX; p.y = r.targetY;
          p.vx = 0; p.vy = 0;
          p.facing = 1;
          p.sitting = true;
          p.animState = 'idle';
          this.respawnPoint = { x: r.altar.x, y: r.altar.y };
          this.audio.rest();
        }
        return;
      }
      r.t += dt;
      const k = clamp(r.t / 1.1, 0, 1);
      const e = k * k * (3 - 2 * k);
      p.hp = Math.round(r.hp0 + (p.maxhp - r.hp0) * e);
      p.st = Math.round(r.st0 + (p.maxst - r.st0) * e);
      p.arrows = Math.round(r.ar0 + (K.ARROW_MAX - r.ar0) * e);
      if (k >= 1 && !r.healed) {
        r.healed = true;
        this.hud.toast('Fate mends its thread.');
      }
      this.particles.update(dt);
      this.camera.update(dt);
      const stand = r.t > 0.3 && (this.input.axis() !== 0 || this.input.pressed('jump') ||
        this.input.pressed('attack') || this.input.pressed('roll'));
      if (stand) this.endRest();
      return;
    }

    this.fade = Math.max(0, this.fade - dt * 2.2);

    this.player.update(dt);

    if (!this.player.dead && this.player.y > this.level.H * 16 + 16) {
      this.player.hp = 0;
      this.player.dead = true;
      this.onPlayerDeath();
    }

    for (const a of this.arrows) a.update(dt, this);
    this.arrows = this.arrows.filter(a => !a.dead);
    if (this.arrows.length > 24) this.arrows.shift();

    for (const e of this.effigies) e.update(dt);

    for (const s of this.slashes) s.t += dt;
    this.slashes = this.slashes.filter(s => s.t < s.dur);

    this.particles.update(dt);
    this.ash.update(dt);

    // sword hits (directional: side / air-up / air-down arcs)
    const p = this.player;
    if (p.action === 'attack' && p.didSwing) {
      const an = p.attackAngles();
      for (const e of this.effigies) {
        if (e.lastSwing === p.swingId) continue;
        const dx = e.x - p.x;
        const dy = (e.y - 14) - p.my;
        if (Math.hypot(dx, dy) > an.r + 10) continue;
        let ang = Math.atan2(dy, dx);
        if (p.facing === -1) ang = Math.PI - ang;
        if (p.atkKind === 'spin' || angleInSweep(ang, an.a0, an.a1)) {
          e.lastSwing = p.swingId;
          const power = p.atkKind === 'heavy' ? 2.3 : p.atkKind === 'spin' ? 1.6 : p.atkKind === 'dash' ? 1.7 : 1;
          e.hit(Math.sign(dx) || p.facing, power);
          this.onEffigyHit(e, p.atkKind || 'light', p.facing);
        }
      }
      for (const it of this.level.decor) {
        if (!it.breakable || it.broken) continue;
        const dx = it.px - p.x;
        const dy = (it.py - 8) - p.my;
        if (Math.hypot(dx, dy) > an.r + 12) continue;
        let ang = Math.atan2(dy, dx);
        if (p.facing === -1) ang = Math.PI - ang;
        if (p.atkKind === 'spin' || angleInSweep(ang, an.a0, an.a1)) this.breakDecor(it);
      }
    }

    // camera
    const look = clamp(p.vx * 0.14, -26, 26);
    this.camera.follow(p.x, p.y - 8, dt, look);
    this.camera.update(dt);

    // interactions
    this.prompt = null;
    let bd = 1e9;
    for (const a of this.level.altars) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < a.r && d < bd) {
        bd = d;
        this.prompt = { label: 'Rest at the Shrine', act: () => this.startRest(a) };
      }
    }
    {
      const d = Math.hypot(this.level.door.x - p.x, this.level.door.y - 24 - p.y);
      if (d < this.level.door.r && d < bd) {
        bd = d;
        this.prompt = {
          label: 'The Sealed Gate',
          act: () => { this.hud.toast('Sealed by the Choir. None shall pass.'); this.audio.door(); },
        };
      }
    }
    if (this.prompt && this.input.pressed('interact')) this.prompt.act();

    // ambient spawns
    const camL = this.camera.left, camT = this.camera.top;
    const pm = this.particleMul();
    this.ashT -= dt;
    if (this.ashT <= 0) {
      this.ashT = 0.09 / pm;
      this.ash.add({
        x: camL + Math.random() * VIEW_W, y: camT - 4,
        vx: -6 - Math.random() * 8, vy: 7 + Math.random() * 9,
        life: 5 + Math.random() * 3, size: 1, color: '#8b93a8', alpha: 0.32,
      });
    }
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.22 / pm;
      this.particles.add({
        x: camL + Math.random() * VIEW_W, y: camT + Math.random() * VIEW_H,
        vx: (Math.random() - 0.5) * 6, vy: -2 - Math.random() * 4,
        life: 3, size: 0.8, color: '#5a6378', alpha: 0.3,
      });
    }
    this.emberT -= dt;
    if (this.emberT <= 0) {
      this.emberT = 0.4 / pm;
      const emitters = this.level.lights.filter(l => l.emit > 0);
      if (emitters.length) {
        const l = emitters[(Math.random() * emitters.length) | 0];
        this.particles.add({
          x: l.x + (Math.random() - 0.5) * 3, y: l.y,
          vx: (Math.random() - 0.5) * 5, vy: -12 - Math.random() * 10,
          life: 0.9 + Math.random() * 0.6, size: 0.9,
          color: '#ffb36b', alpha: 0.9, kind: 'circ', glow: true,
        });
      }
    }
    // slow smoke wisps curling up from candle flames
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.55 / pm;
      const emitters = this.level.lights.filter(l => l.emit > 0);
      if (emitters.length) {
        const l = emitters[(Math.random() * emitters.length) | 0];
        this.particles.add({
          x: l.x + (Math.random() - 0.5) * 2, y: l.y - 3,
          vx: 2 + Math.random() * 3, vy: -9 - Math.random() * 6,
          life: 1.6 + Math.random(), size: 1.1, size1: 2.6,
          color: '#77808f', alpha: 0.16, kind: 'circ',
        });
      }
    }
    // crows crossing the moonlit sky
    this.crowT -= dt;
    if (this.crowT <= 0) {
      this.crowT = 9 + Math.random() * 12;
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.crows.push({
        x: camL + (dir > 0 ? -30 : VIEW_W + 30),
        y: camT + 26 + Math.random() * 70,
        vx: dir * (34 + Math.random() * 18),
        seed: Math.random() * 100,
      });
    }
    for (let i = this.crows.length - 1; i >= 0; i--) {
      const c = this.crows[i];
      c.x += c.vx * dt;
      c.y += Math.sin(this.time * 1.7 + c.seed) * 6 * dt;
      if (c.x < camL - 60 || c.x > camL + VIEW_W + 60) this.crows.splice(i, 1);
    }
  }

  // ------------------------------------------------------------- render ---

  render() {
    const x = this.ctx;
    const camL = this.camera.left;
    const camT = this.camera.top;

    x.fillStyle = C.sky0;
    x.fillRect(0, 0, VIEW_W, VIEW_H);

    this.parallax.draw(x, camL, camT, this.time);
    for (const c of this.crows) this.drawCrow(x, c);

    const Z = this.camera.zoom;
    const visW = VIEW_W / Z;
    const visH = VIEW_H / Z;
    x.save();
    x.translate(-Math.round(camL * Z), -Math.round(camT * Z));
    x.scale(Z, Z);

    // static level (only the visible region)
    const sx = clamp(camL, 0, this.level.W * 16 - visW);
    const sy = clamp(camT, 0, this.level.H * 16 - visH);
    x.drawImage(this.level.staticCanvas, sx, sy, visW, visH, sx, sy, visW, visH);

    this.level.drawFront(x, this.time);

    for (const e of this.effigies) e.draw(x);
    for (const a of this.arrows) a.draw(x);

    this.player.draw(x, this.time);

    // sword arcs — for air up/down slashes a translucent sector fills the
    // exact hit hemisphere, and a bright leading tip rides the blade edge,
    // so the effect can never read as a forward swing.
    for (const s of this.slashes) {
      const k = s.t / s.dur;
      // Track the blade's whip ease over the active window (dur = active+0.06)
      const actK = clamp(s.t / Math.max(0.01, s.dur - 0.06), 0, 1);
      const ease = actK * actK * (3 - 2 * actK);
      const sweep = s.a1 - s.a0;
      const cur = s.a0 + sweep * ease;
      const anti = s.a1 < s.a0;
      x.save();
      x.translate(s.x, s.y);
      x.scale(s.dir, 1);
      if (s.kind === 'spin') {
        x.globalAlpha = (1 - k) * 0.05;
        x.fillStyle = '#bcd4ff';
        x.beginPath();
        x.arc(0, 0, s.r + 2, 0, TAU);
        x.fill();
      } else if (s.atkDir === 'up' || s.atkDir === 'down') {
        x.globalAlpha = (1 - k) * 0.13;
        x.fillStyle = s.atkDir === 'up' ? '#bcd4ff' : '#ffd9a8';
        x.beginPath();
        x.moveTo(0, 0);
        x.arc(0, 0, s.r + 2, s.a0, s.a1, anti);
        x.closePath();
        x.fill();
      }
      x.globalAlpha = (1 - k) * 0.6;
      // The arc trails BEHIND the blade's current angle — a flowing motion
      // blur, never a full geometric sector painted all at once.
      let arcStart;
      if (s.kind === 'spin') arcStart = cur - sweep * 0.62;
      else if (sweep >= 0) arcStart = Math.max(s.a0, cur - sweep * 0.55);
      else arcStart = Math.min(s.a0, cur - sweep * 0.55);
      const arcEnd = cur;
      x.strokeStyle = s.kind === 'heavy' ? '#ffd98a' : '#e8f0f2';
      x.lineWidth = 4 * (1 - k * 0.4);
      x.beginPath();
      x.arc(0, 0, s.r, arcStart, arcEnd, anti);
      x.stroke();
      x.globalAlpha = (1 - k) * 0.45;
      x.strokeStyle = '#8fa3b8';
      x.lineWidth = 2;
      x.beginPath();
      x.arc(0, 0, s.r - 3.5, arcStart, arcEnd, anti);
      x.stroke();
      // bright leading edge at the blade tip
      const leadBack = cur - Math.sign(sweep) * 0.4;
      x.globalAlpha = (1 - k) * 0.7;
      x.strokeStyle = '#ffffff';
      x.lineWidth = 3.4 * (1 - k * 0.35);
      x.beginPath();
      x.arc(0, 0, s.r, leadBack, cur, anti);
      x.stroke();
      x.restore();
    }
    x.globalAlpha = 1;

    if (this.settings.quality !== 'low') this.level.drawForeground(x, this.time);
    this.particles.draw(x, camL, camT);
    this.ash.draw(x, camL, camT);
    this.level.drawFlames(x, this.time, drawFlame);

    x.restore();

    this.renderLighting(camL, camT);

    this.drawFog(x, camL, camT);
    if (this.settings.quality !== 'low' && this.outdoorsHere()) this.drawRain(x);

    x.drawImage(this.vignette, 0, 0);
    const gf = this.grain[(this.time * 24 | 0) % this.grain.length];
    if (gf && this.grainOn()) x.drawImage(gf, 0, 0);

    if (this.fade > 0.002) {
      x.fillStyle = `rgba(0,0,0,${clamp(this.fade, 0, 1)})`;
      x.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    // HUD is authored in a 480x270 logical space and scaled up to the
    // render resolution, so text/panels keep their tuned sizes.
    x.save();
    x.scale(VIEW_W / 480, VIEW_H / 270);
    this.hud.draw(x, this.time);
    x.restore();
  }

  renderLighting(camL, camT) {
    const Z = this.camera.zoom;
    const L = this.lighting;
    L.begin(this.settings.quality === 'low' ? 0.70 : 0.63, '8,11,20');

    for (const z of this.level.darkZones) {
      L.darkZone((z.x - camL) * Z, (z.y - camT) * Z, z.w * Z, z.h * Z, z.a);
    }

    // cold moonlight wash so the outdoors stays readable
    L.light(VIEW_W / 2, VIEW_H * 0.35, 340 * Z, 0.26, '140,165,210', 0.05);

    // the Penitent carries a faint warm lantern
    const p = this.player;
    const fl = 1 + Math.sin(this.time * 7) * 0.03;
    L.light((p.x - camL) * Z, (p.my - camT) * Z, 88 * Z * fl, 0.88, '255,190,120', 0.14);

    for (const l of this.level.lights) {
      const sx = (l.x - camL) * Z;
      const sy = (l.y - camT) * Z;
      if (sx < -90 || sx > VIEW_W + 90 || sy < -90 || sy > VIEW_H + 90) continue;
      const f = 1 + Math.sin(this.time * 9 + l.seed) * 0.07 + Math.sin(this.time * 23 + l.seed * 2.3) * 0.04;
      L.light(sx, sy, l.r * Z * f, 1, l.tint, l.a);
    }

    L.blit(this.ctx);
    L.applyTints(this.ctx);
  }

  drawCrow(x, c) {
    const sx = c.x - this.camera.left;
    const sy = c.y - this.camera.top;
    const flap = Math.sin(this.time * 9 + c.seed) * 3;
    x.strokeStyle = 'rgba(5,7,13,0.9)';
    x.lineWidth = 1.5;
    x.beginPath();
    x.moveTo(sx - 7, sy - flap);
    x.quadraticCurveTo(sx - 3, sy + 1, sx, sy);
    x.quadraticCurveTo(sx + 3, sy + 1, sx + 7, sy - flap);
    x.stroke();
  }

  // Fine drizzle outdoors (screen-space, deterministic so it needs no
  // per-drop state): slanted streaks that wrap around the view.
  drawRain(x) {
    const n = this.settings.quality === 'high' ? 92 : 46;
    const wind = 46, fall = 330;
    x.strokeStyle = 'rgba(165,185,220,0.20)';
    x.lineWidth = 1;
    x.beginPath();
    for (let i = 0; i < n; i++) {
      const seed = i * 97.31;
      const sx = ((seed * 13.7 + this.time * wind) % (VIEW_W + 40)) - 20;
      const sy = ((seed * 7.3 + this.time * fall) % (VIEW_H + 24)) - 12;
      x.moveTo(sx, sy);
      x.lineTo(sx - 1.6, sy + 6);
    }
    x.stroke();
  }

  drawFog(x, camL, camT) {
    const Z = this.camera.zoom;
    x.save();
    for (const f of this.fog) {
      const sx = (f.x - camL) * Z + Math.sin(this.time * f.sp + f.seed) * 16 * Z;
      const sy = (f.y - camT) * Z;
      const sr = f.r * Z;
      if (sx < -sr || sx > VIEW_W + sr) continue;
      x.save();
      x.translate(sx, sy);
      x.scale(1, 0.32);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, sr);
      g.addColorStop(0, `rgba(147,160,189,${f.a * this.fogMul()})`);
      g.addColorStop(1, 'rgba(147,160,189,0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(0, 0, sr, 0, TAU); x.fill();
      x.restore();
    }
    x.restore();
  }

  // ------------------------------------------------------------ overlays ---

  makeVignette() {
    const c = makeCanvas(VIEW_W, VIEW_H);
    const x = getCtx(c);
    const g = x.createRadialGradient(
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.40,
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.98,
    );
    g.addColorStop(0, 'rgba(2,3,8,0)');
    g.addColorStop(1, 'rgba(2,3,8,0.48)');
    x.fillStyle = g;
    x.fillRect(0, 0, VIEW_W, VIEW_H);
    const g2 = x.createLinearGradient(0, 0, 0, 46);
    g2.addColorStop(0, 'rgba(2,3,8,0.45)');
    g2.addColorStop(1, 'rgba(2,3,8,0)');
    x.fillStyle = g2;
    x.fillRect(0, 0, VIEW_W, 46);
    return c;
  }

  makeGrain() {
    const frames = [];
    for (let f = 0; f < 3; f++) {
      const c = makeCanvas(VIEW_W, VIEW_H);
      const x = getCtx(c);
      const img = x.createImageData(VIEW_W, VIEW_H);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
        d[i + 3] = 8;
      }
      x.putImageData(img, 0, 0);
      frames.push(c);
    }
    return frames;
  }
}

function angleInSweep(a, a0, a1) {
  // Signed sweep from a0 to a1 (the combo arcs can exceed PI radians);
  // true if rotating from a0 toward a1 passes angle a.
  const d = a1 - a0;
  if (Math.abs(d) >= TAU) return true;
  const mod = (v) => ((v % TAU) + TAU) % TAU;
  if (d >= 0) return mod(a - a0) <= mod(d);
  return mod(a0 - a) <= mod(-d);
}
