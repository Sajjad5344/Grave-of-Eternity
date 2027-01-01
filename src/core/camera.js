// Smooth-follow camera with look-ahead, world bounds clamping and trauma shake.

import { clamp, damp } from './gfx.js';

export class Camera {
  constructor(vw, vh, zoom = 1.7) {
    this.vw = vw;
    this.vh = vh;
    this.zoom = zoom; // world pixels are scaled by this when drawn
    this.x = vw / 2;
    this.y = vh / 2;
    this.lookX = 0;
    this.lookY = 0;
    this.trauma = 0;
    this.shakeEnabled = true;
    this.ox = 0;
    this.oy = 0;
    this.t = 0;
    this.minX = 0; this.minY = 0;
    this.maxX = vw; this.maxY = vh;
  }

  snap(x, y) { this.x = x; this.y = y; this.lookX = 0; this.lookY = 0; }

  follow(tx, ty, dt, immediateLook = 0) {
    // Look-ahead eases toward the direction of travel.
    this.lookX = damp(this.lookX, immediateLook, 4, dt);
    this.lookY = damp(this.lookY, -12, 4, dt);
    const gx = tx + this.lookX;
    const gy = ty + this.lookY;
    this.x = damp(this.x, gx, 6.5, dt);
    this.y = damp(this.y, gy, 6.5, dt);
    this.clamp();
  }

  get viewW() { return this.vw / this.zoom; } // visible world width
  get viewH() { return this.vh / this.zoom; } // visible world height

  clamp() {
    const hw = this.viewW / 2, hh = this.viewH / 2;
    if (this.maxX - this.minX > this.viewW) this.x = clamp(this.x, this.minX + hw, this.maxX - hw);
    else this.x = (this.minX + this.maxX) / 2;
    if (this.maxY - this.minY > this.viewH) this.y = clamp(this.y, this.minY + hh, this.maxY - hh);
    else this.y = (this.minY + this.maxY) / 2;
  }

  shake(amount) { if (this.shakeEnabled) this.trauma = Math.min(1, this.trauma + amount); }

  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma * 5;
    this.ox = (Math.random() * 2 - 1) * s;
    this.oy = (Math.random() * 2 - 1) * s;
  }

  get left() { return this.x - this.viewW / 2 + this.ox; }
  get top() { return this.y - this.viewH / 2 + this.oy; }
}
