// Arrow projectile — wooden shaft, steel bodkin tip, feather fletching.

import { clamp } from '../core/gfx.js';
import { C } from '../core/theme.js';
import * as K from '../core/constants.js';

export class Arrow {
  constructor(x, y, vx, vy, charge = 1) {
    this.x = x; this.y = y;
    this.px = x; this.py = y;
    this.vx = vx; this.vy = vy;
    this.charge = charge;
    this.t = 0;
    this.stuck = 0;
    this.dead = false;
    this.trailT = 0;
  }

  update(dt, g) {
    this.t += dt;
    if (this.stuck > 0) {
      this.stuck -= dt;
      if (this.stuck <= 0) this.dead = true;
      return;
    }
    if (this.t > 3) { this.dead = true; return; }

    // Integrate in substeps (max ~4px each) so a full-draw arrow travelling
    // at 560px/s cannot tunnel through candles, walls or effigies.
    const speed = Math.hypot(this.vx, this.vy);
    const steps = Math.max(1, Math.ceil((speed * dt) / 4));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vy += K.ARROW_GRAV * sdt;
      this.px = this.x; this.py = this.y;
      this.x += this.vx * sdt;
      this.y += this.vy * sdt;

      // breakable ground props (candles etc.)
      if (g.breakDecorAt(this.x, this.y)) { this.dead = true; return; }

      // tiles
      if (g.level.solidAtPx(this.x, this.y)) {
        this.x = this.px; this.y = this.py;
        this.stuck = 0.8;
        g.audio.knock();
        g.particles.burst(this.x, this.y, 4, {
          speed: 24, life: 0.35, size: 1.1, color: '#6a7386', g: 120, spread: 3,
        });
        return;
      }

      // effigies
      let hit = false;
      for (const e of g.effigies) {
        if (Math.hypot(e.x - this.x, (e.y - 14) - this.y) < 12) {
          e.hit(Math.sign(this.vx) || 1);
          g.onEffigyHit(e, 'bow');
          this.dead = true;
          hit = true;
          break;
        }
      }
      if (hit) return;
    }

    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.035;
      g.particles.add({
        x: this.x, y: this.y, vx: 0, vy: 0, life: 0.18,
        size: 0.8, color: '#9a8a68', alpha: 0.4, kind: 'circ',
      });
    }
  }

  // Drawn inside the camera-translated world pass, so use world coords.
  draw(x) {
    const a = this.stuck > 0 ? clamp(this.stuck / 0.8, 0, 1) : clamp(1 - this.t / 3, 0, 1);
    const ang = Math.atan2(this.vy, this.vx);
    x.save();
    x.globalAlpha = a;
    x.translate(this.x, this.y);
    x.rotate(ang);
    // feather fletching
    x.fillStyle = '#b8a888';
    x.beginPath();
    x.moveTo(-6, 0); x.lineTo(-3.2, -1.7); x.lineTo(-3.2, 0);
    x.moveTo(-6, 0); x.lineTo(-3.2, 1.7); x.lineTo(-3.2, 0);
    x.fill();
    // wooden shaft
    x.fillStyle = C.woodLight;
    x.fillRect(-6, -0.6, 10, 1.2);
    // steel tip
    x.fillStyle = C.steelEdge;
    x.beginPath();
    x.moveTo(4, -1.1); x.lineTo(7, 0); x.lineTo(4, 1.1);
    x.closePath(); x.fill();
    x.restore();
  }
}
