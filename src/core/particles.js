// Lightweight particle pool. Particles live in world space; the renderer
// translates by the camera before drawing.

import { TAU } from './gfx.js';

export class Particles {
  constructor(max = 700) {
    this.max = max;
    this.list = [];
  }

  add(p) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      x: 0, y: 0, vx: 0, vy: 0,
      g: 0, drag: 0,
      t: 0, life: 1,
      size: 1, size1: null,
      color: '#fff', color1: null,
      alpha: 1, kind: 'rect',
      spin: 0, angle: Math.random() * TAU,
      glow: false,
      ...p,
    });
  }

  burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = (o.angle !== undefined ? o.angle : Math.random() * TAU) + (Math.random() - 0.5) * (o.spread !== undefined ? o.spread : TAU);
      const sp = (o.speed || 30) * (0.4 + Math.random() * 0.8);
      this.add({
        x, y,
        vx: Math.cos(a) * sp + (o.vx || 0),
        vy: Math.sin(a) * sp + (o.vy || 0),
        g: o.g || 0,
        drag: o.drag !== undefined ? o.drag : 1.5,
        life: (o.life || 0.6) * (0.6 + Math.random() * 0.7),
        size: (o.size || 1.5) * (0.6 + Math.random() * 0.8),
        size1: o.size1 !== undefined ? o.size1 : null,
        color: o.color || '#fff',
        color1: o.color1 || null,
        alpha: o.alpha !== undefined ? o.alpha : 1,
        kind: o.kind || 'rect',
        glow: !!o.glow,
        spin: o.spin || 0,
      });
    }
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.t += dt;
      if (p.t >= p.life) { l.splice(i, 1); continue; }
      if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }
  }

  // Particles live in world space. The caller must already have applied the
  // camera translation; camLeft/camTop are only used for view culling.
  draw(x, camLeft = 0, camTop = 0) {
    const l = this.list;
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      const k = p.t / p.life;
      const a = p.alpha * (1 - k);
      const sx = p.x - camLeft;
      const sy = p.y - camTop;
      if (sx < -20 || sx > 500 || sy < -20 || sy > 290) continue;
      const px = p.x;
      const py = p.y;
      x.globalAlpha = a;
      const col = p.color1 ? mixColor(p.color, p.color1, k) : p.color;
      x.fillStyle = col;
      if (p.glow) x.globalCompositeOperation = 'lighter';
      const s = p.size1 !== null && p.size1 !== undefined ? p.size + (p.size1 - p.size) * k : p.size;
      if (p.kind === 'rect') {
        const w = Math.max(0.6, s), h = Math.max(0.6, s * 0.8);
        if (p.spin) {
          x.save(); x.translate(px, py); x.rotate(p.angle);
          x.fillRect(-w / 2, -h / 2, w, h);
          x.restore();
        } else {
          x.fillRect(px - w / 2, py - h / 2, w, h);
        }
      } else if (p.kind === 'circ') {
        x.beginPath(); x.arc(px, py, Math.max(0.4, s * (1 - k * 0.5)), 0, TAU); x.fill();
      } else if (p.kind === 'spark') {
        x.strokeStyle = col; x.lineWidth = Math.max(0.5, s * 0.5);
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px - p.vx * 0.03, py - p.vy * 0.03);
        x.stroke();
      }
      if (p.glow) x.globalCompositeOperation = 'source-over';
    }
    x.globalAlpha = 1;
  }
}

function mixColor(c0, c1, t) {
  const a = parse(c0), b = parse(c1);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

function parse(c) {
  if (c[0] === '#') {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = c.match(/(\d+),\s*(\d+),\s*(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : [255, 255, 255];
}
