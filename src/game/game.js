// Game orchestration: state machine, world update, and the render pipeline
// (parallax -> level -> actors -> lighting -> fog -> grain -> HUD).

import { VIEW_W, VIEW_H } from '../core/constants.js';
import { makeCanvas, getCtx, clamp, lerp, TAU, withAlpha } from '../core/gfx.js';
import { RNG } from '../core/rng.js';
import { Input } from '../core/input.js';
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
    this.bolts = [];
    this.slashes = [];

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

    this.vignette = this.makeVignette();
    this.grain = this.makeGrain();
    this.fog = [];
    for (let i = 0; i < 16; i++) {
      this.fog.push({
        x: this.rng.range(0, this.level.W * 16),
        y: this.rng.range(380, 500),
        r: this.rng.range(40, 110),
        sp: this.rng.range(0.15, 0.5),
        seed: this.rng.range(0, 100),
        a: this.rng.range(0.05, 0.09),
      });
    }
  }

  // ------------------------------------------------------------- utils ---

  mouseWorld() {
    return {
      x: this.input.mouse.x + this.camera.left,
      y: this.input.mouse.y + this.camera.top,
    };
  }

  spawnSlash(player, c) {
    this.slashes.push({
      x: player.x, y: player.my, dir: player.facing,
      a0: c.a0, a1: c.a1, r: c.r, t: 0, dur: 0.17,
    });
  }

  onEffigyHit(e, kind, dir) {
    const chips = kind === 'bow' ? 8 : 12;
    this.particles.burst(e.x, e.y - 16, chips, {
      speed: 40, life: 0.7, size: 1.6, color: '#6a4c2e', g: 220, spread: TAU,
    });
    this.particles.burst(e.x, e.y - 16, 5, {
      speed: 60, life: 0.3, size: 1.2, color: '#d8cdb0', g: 100, spread: TAU, glow: true,
    });
    this.audio.knock();
    this.camera.shake(0.09);
  }

  onPlayerDeath() {
    this.state = 'dead';
    this.deathT = 0;
    this.audio.door();
  }

  respawn() {
    this.player.reset(this.respawnPoint.x, this.respawnPoint.y);
    this.bolts.length = 0;
    this.slashes.length = 0;
    this.camera.snap(this.player.x, this.player.y - 8);
    this.state = 'play';
    this.fade = 1;
    this.hud.toast('You rise again.');
  }

  startRest(altar) {
    this.resting = { t: 0, altar, done: false };
    this.audio.rest();
  }

  // ------------------------------------------------------------- update ---

  step(dt) {
    this.time += dt;

    if (this.input.pressed('mute')) {
      const m = this.audio.toggleMute();
      this.hud.toast(m ? 'Sound off' : 'Sound on', 1.2);
    }
    if (this.input.pressed('help')) this.hud.showHelp = !this.hud.showHelp;

    switch (this.state) {
      case 'title': {
        // slow pan across the level behind the title
        const span = this.level.W * 16 - VIEW_W;
        this.camera.x = VIEW_W / 2 + (Math.sin(this.time * 0.045) * 0.5 + 0.5) * span;
        this.camera.y = 300;
        this.fade = Math.max(0, this.fade - dt * 1.1);
        if (this.input.anyKey) {
          this.state = 'play';
          this.fade = 1;
          this.audio.unlock();
          this.audio.ui();
        }
        break;
      }
      case 'play':
        this.updatePlay(dt);
        if (this.input.pressed('pause')) { this.state = 'pause'; this.audio.ui(); }
        break;
      case 'pause':
        if (this.input.pressed('pause')) { this.state = 'play'; this.audio.ui(); }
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

  updatePlay(dt) {
    // resting sequence (shrine)
    if (this.resting) {
      const r = this.resting;
      r.t += dt;
      if (r.t < 0.45) {
        this.fade = Math.min(1, this.fade + dt * 2.4);
      } else {
        if (!r.done) {
          r.done = true;
          this.player.x = r.altar.x;
          this.player.y = r.altar.y;
          this.player.vx = 0; this.player.vy = 0;
          this.player.hp = this.player.maxhp;
          this.player.st = this.player.maxst;
          this.respawnPoint = { x: r.altar.x, y: r.altar.y };
          this.hud.toast('Fate mends its thread.');
        }
        this.fade = Math.max(0, this.fade - dt * 2.0);
        if (r.t > 0.95) this.resting = null;
      }
      this.particles.update(dt);
      this.camera.update(dt);
      return;
    }

    this.fade = Math.max(0, this.fade - dt * 2.2);

    this.player.update(dt);

    if (!this.player.dead && this.player.y > this.level.H * 16 + 16) {
      this.player.hp = 0;
      this.player.dead = true;
      this.onPlayerDeath();
    }

    for (const b of this.bolts) b.update(dt, this);
    this.bolts = this.bolts.filter(b => !b.dead);
    if (this.bolts.length > 24) this.bolts.shift();

    for (const e of this.effigies) e.update(dt);

    for (const s of this.slashes) s.t += dt;
    this.slashes = this.slashes.filter(s => s.t < s.dur);

    this.particles.update(dt);
    this.ash.update(dt);

    // sword hits
    const p = this.player;
    if (p.action === 'attack' && p.didSwing) {
      const c = K.COMBO[p.combo];
      for (const e of this.effigies) {
        if (e.lastSwing === p.swingId) continue;
        const dx = e.x - p.x;
        const dy = (e.y - 14) - p.my;
        if (Math.hypot(dx, dy) > c.r + 10) continue;
        let ang = Math.atan2(dy, dx);
        if (p.facing === -1) ang = Math.PI - ang;
        if (angleInSweep(ang, c.a0, c.a1)) {
          e.lastSwing = p.swingId;
          e.hit(p.facing);
          this.onEffigyHit(e, 'sword', p.facing);
        }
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
    this.ashT -= dt;
    if (this.ashT <= 0) {
      this.ashT = 0.09;
      this.ash.add({
        x: camL + Math.random() * VIEW_W, y: camT - 4,
        vx: -6 - Math.random() * 8, vy: 7 + Math.random() * 9,
        life: 5 + Math.random() * 3, size: 1, color: '#8b93a8', alpha: 0.32,
      });
    }
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.22;
      this.particles.add({
        x: camL + Math.random() * VIEW_W, y: camT + Math.random() * VIEW_H,
        vx: (Math.random() - 0.5) * 6, vy: -2 - Math.random() * 4,
        life: 3, size: 0.8, color: '#5a6378', alpha: 0.3,
      });
    }
    this.emberT -= dt;
    if (this.emberT <= 0) {
      this.emberT = 0.4;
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
  }

  // ------------------------------------------------------------- render ---

  render() {
    const x = this.ctx;
    const camL = this.camera.left;
    const camT = this.camera.top;

    x.fillStyle = C.sky0;
    x.fillRect(0, 0, VIEW_W, VIEW_H);

    this.parallax.draw(x, camL, camT, this.time);

    x.save();
    x.translate(-Math.round(camL), -Math.round(camT));

    // static level (only the visible region)
    const sx = clamp(camL, 0, this.level.W * 16 - VIEW_W);
    const sy = clamp(camT, 0, this.level.H * 16 - VIEW_H);
    x.drawImage(this.level.staticCanvas, sx, sy, VIEW_W, VIEW_H, sx, sy, VIEW_W, VIEW_H);

    this.level.drawFront(x, this.time);

    for (const e of this.effigies) e.draw(x);
    for (const b of this.bolts) b.draw(x);

    this.player.draw(x, this.time);

    // sword arcs
    for (const s of this.slashes) {
      const k = s.t / s.dur;
      x.save();
      x.translate(s.x, s.y);
      x.scale(s.dir, 1);
      x.globalAlpha = (1 - k) * 0.85;
      x.strokeStyle = '#e8f0f2';
      x.lineWidth = 4.5 * (1 - k * 0.4);
      x.beginPath();
      x.arc(0, 0, s.r, s.a0, s.a1, s.a1 < s.a0);
      x.stroke();
      x.globalAlpha = (1 - k) * 0.45;
      x.strokeStyle = '#8fa3b8';
      x.lineWidth = 2;
      x.beginPath();
      x.arc(0, 0, s.r - 3.5, s.a0, s.a1, s.a1 < s.a0);
      x.stroke();
      x.restore();
    }

    this.particles.draw(x, camL, camT);
    this.ash.draw(x, camL, camT);
    this.level.drawFlames(x, this.time, drawFlame);

    x.restore();

    this.renderLighting(camL, camT);

    this.drawFog(x, camL, camT);

    x.drawImage(this.vignette, 0, 0);
    const gf = this.grain[(this.time * 24 | 0) % this.grain.length];
    if (gf) x.drawImage(gf, 0, 0);

    if (this.fade > 0.002) {
      x.fillStyle = `rgba(0,0,0,${clamp(this.fade, 0, 1)})`;
      x.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    this.hud.draw(x, this.time);
  }

  renderLighting(camL, camT) {
    const L = this.lighting;
    L.begin(0.70, '8,11,20');

    for (const z of this.level.darkZones) {
      L.darkZone(z.x - camL, z.y - camT, z.w, z.h, z.a);
    }

    // cold moonlight wash so the outdoors stays readable
    L.light(VIEW_W / 2, VIEW_H * 0.35, 340, 0.22, '140,165,210', 0.04);

    // the Penitent carries a faint warm lantern
    const p = this.player;
    const fl = 1 + Math.sin(this.time * 7) * 0.03;
    L.light(p.x - camL, p.my - camT, 74 * fl, 0.85, '255,190,120', 0.12);

    for (const l of this.level.lights) {
      const sx = l.x - camL;
      const sy = l.y - camT;
      if (sx < -90 || sx > VIEW_W + 90 || sy < -90 || sy > VIEW_H + 90) continue;
      const f = 1 + Math.sin(this.time * 9 + l.seed) * 0.07 + Math.sin(this.time * 23 + l.seed * 2.3) * 0.04;
      L.light(sx, sy, l.r * f, 1, l.tint, l.a);
    }

    L.blit(this.ctx);
    L.applyTints(this.ctx);
  }

  drawFog(x, camL, camT) {
    x.save();
    for (const f of this.fog) {
      const sx = f.x - camL + Math.sin(this.time * f.sp + f.seed) * 16;
      const sy = f.y - camT;
      if (sx < -f.r || sx > VIEW_W + f.r) continue;
      x.save();
      x.translate(sx, sy);
      x.scale(1, 0.32);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, f.r);
      g.addColorStop(0, `rgba(147,160,189,${f.a})`);
      g.addColorStop(1, 'rgba(147,160,189,0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(0, 0, f.r, 0, TAU); x.fill();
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
