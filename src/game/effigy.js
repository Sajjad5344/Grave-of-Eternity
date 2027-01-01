// Wooden training effigy — wobbles when struck. (Not a real enemy... yet.)

import { TAU } from '../core/gfx.js';

export class Effigy {
  constructor(x, y, img) {
    this.x = x;
    this.y = y;
    this.img = img;
    this.a = 0;
    this.av = 0;
    this.flash = 0;
    this.lastSwing = -1;
  }

  hit(dir, power = 1) {
    this.av += dir * 2.4 * power;
    this.flash = 0.2;
  }

  update(dt) {
    this.av += (-this.a * 30 - this.av * 3.2) * dt;
    this.a += this.av * dt;
    this.flash -= dt;
  }

  draw(x) {
    x.save();
    x.translate(Math.round(this.x), Math.round(this.y));
    x.rotate(this.a);
    x.drawImage(this.img, -10, -30);
    if (this.flash > 0) {
      x.globalAlpha = Math.min(1, this.flash * 4);
      x.globalCompositeOperation = 'lighter';
      x.drawImage(this.img, -10, -30);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }
    x.restore();
  }
}
