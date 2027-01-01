// Procedural night-sky parallax: sky gradient, moon, stars, drifting clouds,
// and two silhouette strips (far cathedral spires / mid ruins & dead trees).

import { makeCanvas, getCtx, TAU, clamp } from './gfx.js';
import { C } from './theme.js';

const STRIP_W = 960;

export class Parallax {
  constructor(vw, vh, rng) {
    this.vw = vw;
    this.vh = vh;
    this.rng = rng;
    this.farF = 0.12;
    this.midF = 0.30;
    this.starF = 0.05;

    this.stars = this.buildStars();
    this.far = this.buildFar();
    this.mid = this.buildMid();

    this.clouds = [];
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: rng.range(0, STRIP_W),
        y: rng.range(18, 90),
        w: rng.range(70, 170),
        h: rng.range(8, 18),
        sp: rng.range(1.2, 3.4),
        a: rng.range(0.25, 0.5),
      });
    }
    this.moonX = vw * 0.72;
    this.moonY = vh * 0.24;
  }

  buildStars() {
    const c = makeCanvas(STRIP_W, this.vh);
    const x = getCtx(c);
    const rng = this.rng;
    for (let i = 0; i < 150; i++) {
      const sx = rng.range(0, STRIP_W);
      const sy = rng.range(0, this.vh * 0.62);
      const a = rng.range(0.15, 0.8);
      const s = rng.chance(0.12) ? 2 : 1;
      x.fillStyle = `rgba(190,205,235,${a})`;
      x.fillRect(sx, sy, s, s);
    }
    // A few brighter cross stars
    for (let i = 0; i < 10; i++) {
      const sx = rng.range(0, STRIP_W);
      const sy = rng.range(0, this.vh * 0.5);
      x.fillStyle = 'rgba(215,228,250,0.75)';
      x.fillRect(sx, sy, 1, 3);
      x.fillRect(sx - 1, sy + 1, 3, 1);
    }
    return c;
  }

  buildFar() {
    const c = makeCanvas(STRIP_W, this.vh);
    const x = getCtx(c);
    const rng = this.rng;
    const baseY = this.vh * 0.86;

    // Ground band
    x.fillStyle = C.far;
    x.fillRect(0, baseY, STRIP_W, this.vh - baseY);

    // Cathedral spires and towers
    let px = -20;
    while (px < STRIP_W + 40) {
      const kind = rng.next();
      if (kind < 0.45) {
        // Tall spire
        const w = rng.range(18, 34);
        const h = rng.range(90, 210);
        x.fillStyle = C.far;
        x.fillRect(px, baseY - h, w, h);
        // spire tip
        x.beginPath();
        x.moveTo(px - 2, baseY - h);
        x.lineTo(px + w / 2, baseY - h - rng.range(30, 70));
        x.lineTo(px + w + 2, baseY - h);
        x.closePath();
        x.fill();
        // pinnacles
        for (let k = 0; k < 3; k++) {
          const ox = px + (w / 2) + (k - 1) * (w / 2 + 6);
          x.fillRect(ox - 1.5, baseY - h - 14, 3, 16);
          x.beginPath();
          x.moveTo(ox - 3, baseY - h - 14);
          x.lineTo(ox, baseY - h - 24);
          x.lineTo(ox + 3, baseY - h - 14);
          x.closePath();
          x.fill();
        }
        px += w + rng.range(8, 26);
      } else if (kind < 0.8) {
        // Broken tower
        const w = rng.range(14, 26);
        const h = rng.range(50, 130);
        x.fillStyle = C.far;
        x.fillRect(px, baseY - h, w, h);
        // crenellation
        for (let k = 0; k < w; k += 6) x.fillRect(px + k, baseY - h - 4, 3, 4);
        px += w + rng.range(10, 30);
      } else {
        // Low chapel block with apse
        const w = rng.range(40, 80);
        const h = rng.range(28, 50);
        x.fillStyle = C.far;
        x.fillRect(px, baseY - h, w, h);
        x.beginPath();
        x.moveTo(px + w * 0.3, baseY - h);
        x.lineTo(px + w * 0.5, baseY - h - 22);
        x.lineTo(px + w * 0.7, baseY - h);
        x.closePath();
        x.fill();
        px += w + rng.range(12, 34);
      }
    }
    return c;
  }

  buildMid() {
    const c = makeCanvas(STRIP_W, this.vh);
    const x = getCtx(c);
    const rng = this.rng;
    const baseY = this.vh * 0.94;

    x.fillStyle = C.mid;
    x.fillRect(0, baseY, STRIP_W, this.vh - baseY);

    let px = 10;
    while (px < STRIP_W - 20) {
      const kind = rng.next();
      if (kind < 0.22) {
        // Gothic arch ruin
        const w = rng.range(26, 44);
        const h = rng.range(48, 84);
        x.fillStyle = C.mid;
        x.fillRect(px, baseY - h, 5, h);
        x.fillRect(px + w - 5, baseY - h, 5, h);
        x.beginPath();
        x.moveTo(px + 5, baseY - h);
        x.quadraticCurveTo(px + w / 2, baseY - h - 26, px + w - 5, baseY - h);
        x.lineTo(px + w - 5, baseY - h + 8);
        x.quadraticCurveTo(px + w / 2, baseY - h - 12, px + 5, baseY - h + 8);
        x.closePath();
        x.fill();
        px += w + rng.range(14, 40);
      } else if (kind < 0.45) {
        // Dead tree
        const h = rng.range(36, 72);
        drawDeadTree(x, px, baseY, h, rng, C.mid);
        px += rng.range(24, 46);
      } else if (kind < 0.62) {
        // Hooded statue silhouette
        const h = rng.range(26, 40);
        x.fillStyle = C.mid;
        x.fillRect(px - 6, baseY - 4, 12, 4);
        x.beginPath();
        x.moveTo(px - 5, baseY - 4);
        x.quadraticCurveTo(px - 6, baseY - h * 0.7, px, baseY - h);
        x.quadraticCurveTo(px + 6, baseY - h * 0.7, px + 5, baseY - 4);
        x.closePath();
        x.fill();
        px += rng.range(18, 36);
      } else if (kind < 0.82) {
        // Graveyard cluster
        const n = rng.int(2, 4);
        for (let k = 0; k < n; k++) {
          const gx = px + k * rng.range(8, 14);
          const gh = rng.range(8, 16);
          x.fillStyle = C.mid;
          x.fillRect(gx, baseY - gh, 6, gh);
          x.beginPath();
          x.arc(gx + 3, baseY - gh, 3, Math.PI, 0);
          x.fill();
        }
        px += n * 12 + rng.range(16, 36);
      } else {
        // Iron fence
        const w = rng.range(30, 60);
        x.fillStyle = C.mid;
        for (let k = 0; k <= w; k += 6) x.fillRect(px + k, baseY - 18, 1.5, 18);
        x.fillRect(px, baseY - 18, w, 1.5);
        x.fillRect(px, baseY - 10, w, 1);
        px += w + rng.range(16, 40);
      }
    }
    return c;
  }

  drawSky(x, camLeft, time) {
    const w = this.vw, h = this.vh;
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, C.sky0);
    g.addColorStop(0.45, C.sky1);
    g.addColorStop(0.8, C.sky2);
    g.addColorStop(1, C.sky3);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);

    // Moon (almost fixed, tiny parallax)
    const mx = this.moonX - camLeft * 0.02;
    const my = this.moonY;
    const mg = x.createRadialGradient(mx, my, 4, mx, my, 70);
    mg.addColorStop(0, 'rgba(200,215,240,0.30)');
    mg.addColorStop(1, 'rgba(200,215,240,0)');
    x.fillStyle = mg;
    x.beginPath(); x.arc(mx, my, 70, 0, TAU); x.fill();

    x.fillStyle = C.moon;
    x.beginPath(); x.arc(mx, my, 13, 0, TAU); x.fill();
    x.fillStyle = C.moonDim;
    x.beginPath(); x.arc(mx - 4, my - 3, 2.5, 0, TAU); x.fill();
    x.beginPath(); x.arc(mx + 4, my + 4, 1.8, 0, TAU); x.fill();
    x.beginPath(); x.arc(mx + 1, my - 6, 1.3, 0, TAU); x.fill();

    // Stars
    this.drawStrip(x, this.stars, camLeft * this.starF);

    // Clouds
    x.fillStyle = C.cloud;
    for (const cl of this.clouds) {
      const cx = wrap(cl.x + time * cl.sp - camLeft * 0.08, STRIP_W) - 100;
      x.globalAlpha = cl.a;
      x.beginPath();
      x.ellipse(cx, cl.y, cl.w / 2, cl.h / 2, 0, 0, TAU);
      x.ellipse(cx + cl.w * 0.25, cl.y - cl.h * 0.4, cl.w / 3, cl.h / 2, 0, 0, TAU);
      x.fill();
    }
    x.globalAlpha = 1;
  }

  drawStrip(x, img, offset) {
    const w = img.width;
    let off = -((offset % w) + w) % w;
    x.drawImage(img, off, 0);
    if (off + w < this.vw) x.drawImage(img, off + w, 0);
  }

  drawLayer(x, img, factor, camLeft, anchorBottom = true) {
    const off = -(((camLeft * factor) % STRIP_W) + STRIP_W) % STRIP_W;
    const dy = anchorBottom ? this.vh - img.height : 0;
    x.drawImage(img, off, dy);
    if (off + STRIP_W < this.vw) x.drawImage(img, off + STRIP_W, dy);
  }

  draw(x, camLeft, camTop, time) {
    this.drawSky(x, camLeft, time);
    // Subtle vertical drift with camera
    x.save();
    x.translate(0, clamp((camTop - 100) * 0.06, -12, 12));
    this.drawLayer(x, this.far, this.farF, camLeft);
    this.drawLayer(x, this.mid, this.midF, camLeft);
    x.restore();
  }
}

function wrap(v, m) { return ((v % m) + m) % m; }

function drawDeadTree(x, px, baseY, h, rng, color) {
  x.strokeStyle = color;
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(px, baseY);
  x.quadraticCurveTo(px + rng.range(-6, 6), baseY - h * 0.5, px + rng.range(-4, 4), baseY - h);
  x.stroke();
  const topX = px, topY = baseY - h;
  x.lineWidth = 1.5;
  const branches = rng.int(3, 5);
  for (let i = 0; i < branches; i++) {
    const by = baseY - h * rng.range(0.35, 0.95);
    const dir = rng.chance(0.5) ? -1 : 1;
    const len = rng.range(6, 16);
    x.beginPath();
    x.moveTo(px, by);
    x.quadraticCurveTo(px + dir * len * 0.6, by - 4, px + dir * len, by - rng.range(4, 10));
    x.stroke();
  }
}
