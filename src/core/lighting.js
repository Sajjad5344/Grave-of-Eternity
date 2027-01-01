// Darkness + dynamic lights.
// A mask canvas is filled with ambient darkness, "holes" are punched with
// destination-out radial gradients, then the mask is blitted over the scene.
// A second additive pass tints each light with its warm/cold colour.

import { makeCanvas, getCtx, TAU } from './gfx.js';

export class Lighting {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.c = makeCanvas(w, h);
    this.x = getCtx(this.c);
    this.tints = [];
  }

  begin(ambient = 0.86, tintColor = '4,6,12') {
    const x = this.x;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, this.w, this.h);
    x.fillStyle = `rgba(${tintColor},${ambient})`;
    x.fillRect(0, 0, this.w, this.h);
    this.tints.length = 0;
  }

  darkZone(sx, sy, w, h, a) {
    this.x.fillStyle = `rgba(1,2,6,${a})`;
    this.x.fillRect(sx, sy, w, h);
  }

  // Punch a hole in the darkness. sx/sy are screen-space.
  light(sx, sy, r, strength = 1, tint = null, tintA = 0.10) {
    const x = this.x;
    x.globalCompositeOperation = 'destination-out';
    const g = x.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.55, `rgba(0,0,0,${strength * 0.72})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.beginPath();
    x.arc(sx, sy, r, 0, TAU);
    x.fill();
    if (tint) this.tints.push({ sx, sy, r, tint, a: tintA });
  }

  blit(target) {
    target.drawImage(this.c, 0, 0);
  }

  // Additive colour glow on top of the lit scene.
  applyTints(target) {
    if (!this.tints.length) return;
    const x = target;
    x.save();
    x.globalCompositeOperation = 'screen';
    for (const t of this.tints) {
      const g = x.createRadialGradient(t.sx, t.sy, 0, t.sx, t.sy, t.r);
      g.addColorStop(0, `rgba(${t.tint},${t.a})`);
      g.addColorStop(1, `rgba(${t.tint},0)`);
      x.fillStyle = g;
      x.beginPath();
      x.arc(t.sx, t.sy, t.r, 0, TAU);
      x.fill();
    }
    x.restore();
  }
}
