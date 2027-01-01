// Crossbow bolt projectile.

import { clamp, TAU } from '../core/gfx.js';
import { C } from '../core/theme.js';
import * as K from '../core/constants.js';

export class Bolt {
  constructor(x, y, vx, vy) {
    this.x = x; this.y = y;
    this.px = x; this.py = y;
    this.vx = vx; this.vy = vy;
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
    if (this.t > 3.5) { this.dead = true; return; }

    this.vy += K.BOLT_GRAV * dt;
    this.px = this.x; this.py = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.03;
      g.particles.add({
        x: this.x, y: this.y, vx: 0, vy: 0, life: 0.22,
        size: 1, color: '#8fa1b1', alpha: 0.5, kind: 'circ',
      });
    }

    // tiles
    if (g.level.solidAtPx(this.x, this.y)) {
      this.x = this.px; this.y = this.py;
      this.stuck = 1.4;
      g.audio.knock();
      g.particles.burst(this.x, this.y, 5, {
        speed: 26, life: 0.4, size: 1.2, color: '#6a7386', g: 120, spread: 3,
      });
      return;
    }

    // effigies
    for (const e of g.effigies) {
      if (Math.hypot(e.x - this.x, (e.y - 14) - this.y) < 12) {
        e.hit(Math.sign(this.vx) || 1);
        g.onEffigyHit(e, 'bow');
        this.dead = true;
        return;
      }
    }
  }

  // Drawn inside the camera-translated world pass, so use world coords.
  draw(x) {
    const px = this.x, py = this.y;
    const a = this.stuck > 0 ? clamp(this.stuck / 1.4, 0, 1) : clamp(1 - this.t / 3.5, 0, 1);
    const ang = Math.atan2(this.vy, this.vx);
    x.save();
    x.globalAlpha = a;
    x.translate(px, py);
    x.rotate(ang);
    x.fillStyle = C.steel1;
    x.fillRect(-4, -0.5, 8, 1);
    x.fillStyle = C.steelEdge;
    x.fillRect(2, -1, 2.5, 2);
    x.fillStyle = C.cloth;
    x.fillRect(-4.5, -1.5, 1.5, 3);
    x.restore();
  }
}
