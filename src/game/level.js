// The level: tile grid, decor, lights and the pre-rendered static canvas.
//
// Grid values: 0 = open air, 1 = solid stone, 2 = one-way platform,
// 3 = background wall (crypt brick, non-solid).
//
// Layout (left -> right): spawn plaza, ascent, high terrace, dip, second
// terrace, chasm with a broken bridge, graveyard, crypt (carved into a
// hill), and finally the sealed gate.

import { makeCanvas, getCtx, clamp } from '../core/gfx.js';
import { hash2 } from '../core/rng.js';
import { TILE } from '../core/constants.js';
import { buildTiles, buildDecor, drawBanner } from '../core/sprites.js';

export class Level {
  constructor(rng) {
    this.rng = rng;
    this.W = 130;
    this.H = 34;
    this.g = new Uint8Array(this.W * this.H);
    this.gy = new Int16Array(this.W);
    this.decor = [];
    this.lights = [];
    this.darkZones = [];
    this.effigies = [];
    this.altars = [];
    this.door = null;
    this.spawnPx = { x: 5 * TILE + 8, y: 27 * TILE };

    this.tiles = buildTiles(rng);
    this.dec = buildDecor(rng);

    this.buildTiles();
    this.buildDecor();

    this.staticCanvas = makeCanvas(this.W * TILE, this.H * TILE);
    this.renderStatic();
  }

  // ------------------------------------------------------------ grid ---

  inBounds(tx, ty) { return tx >= 0 && ty >= 0 && tx < this.W && ty < this.H; }
  get(tx, ty) {
    if (tx < 0 || tx >= this.W) return 1;
    if (ty < 0) return 0;
    if (ty >= this.H) return 1;
    return this.g[ty * this.W + tx];
  }
  set(tx, ty, v) { if (this.inBounds(tx, ty)) this.g[ty * this.W + tx] = v; }
  fillTiles(x, y, w, h, v) {
    for (let ty = y; ty < y + h; ty++)
      for (let tx = x; tx < x + w; tx++) this.set(tx, ty, v);
  }
  solidAtPx(px, py) { return this.get(Math.floor(px / TILE), Math.floor(py / TILE)) === 1; }

  // ---------------------------------------------------------- build ----

  buildTiles() {
    const prof = new Int16Array(this.W).fill(27);
    const range = (a, b, v) => { for (let x = a; x <= b; x++) prof[x] = v; };
    range(0, 18, 27);
    prof[19] = 26; prof[20] = 25; prof[21] = 24;
    range(22, 40, 23);
    range(41, 45, 27);
    prof[46] = 26; prof[47] = 24;   // dip exit steps (1, then 2, then 1)
    range(48, 58, 23);
    prof[59] = 27; prof[60] = 27;
    range(61, 68, 32);            // chasm
    range(69, 82, 27);
    prof[83] = 28; prof[84] = 29; prof[85] = 30;
    range(86, 106, 31);           // crypt floor
    prof[107] = 30; prof[108] = 29; prof[109] = 28;
    range(110, 129, 27);

    for (let x = 0; x < this.W; x++) {
      this.gy[x] = prof[x];
      for (let y = prof[x]; y < this.H; y++) this.set(x, y, 1);
    }

    // Crypt hill: solid mass, then carve the chamber + entrance corridor.
    this.fillTiles(83, 21, 24, 13, 1);
    this.fillTiles(87, 24, 20, 7, 3);   // chamber + east exit corridor (brick)
    this.fillTiles(83, 25, 4, 6, 3);    // entrance corridor (opens the hill face)

    // Chasm backdrop brick
    this.fillTiles(61, 28, 8, 4, 3);

    // One-way platforms
    const plat = (x, y, w) => this.fillTiles(x, y, w, 1, 2);
    plat(8, 24, 4);      // plaza
    plat(30, 20, 4);     // terrace 1
    plat(42, 24, 4);     // dip
    plat(52, 20, 4);     // terrace 2
    plat(61, 27, 3);     // bridge west
    plat(66, 27, 3);     // bridge east
    plat(63, 29, 3);     // chasm climb
    plat(72, 24, 4);     // graveyard
    plat(112, 24, 4);    // gate approach

    // Boundaries
    this.fillTiles(0, 22, 2, 12, 1);
    this.fillTiles(128, 21, 2, 13, 1);

    // The sealed gate: solid wall with a door face.
    this.fillTiles(119, 16, 8, 18, 1);

    // Pillars in buildDecor are background setpieces (non-solid).
  }

  groundYAt(tx) { return this.gy[clamp(tx, 0, this.W - 1)]; }

  solidPillar(tx, gy, h) {
    for (let y = gy - h; y < gy; y++) this.set(tx, y, 1);
  }

  buildDecor() {
    const d = this.dec;
    const S = (type, tx, opts = {}) => {
      const gy = this.groundYAt(tx);
      const item = {
        type,
        px: tx * TILE + 8,
        py: gy * TILE,
        seed: hash2(tx, gy, 7) * 100,
        ...opts,
      };
      this.decor.push(item);
      return item;
    };

    // Pillars (solid columns)
    const pillar = (tx, hTiles) => {
      const gy = this.groundYAt(tx);
      // Visual only: the Penitent walks in front of background pillars.
      this.decor.push({ type: 'pillar', px: tx * TILE + 8, py: gy * TILE, h: hTiles * TILE, seed: hash2(tx, 1, 3) * 100 });
    };
    pillar(2, 4);
    pillar(24, 5); pillar(38, 5);
    pillar(48, 5); pillar(54, 5);

    // Background arches
    S('arch', 27, { w: 40 });
    S('arch', 35, { w: 40 });
    S('arch', 51, { w: 44 });

    // Hanging banners
    S('banner', 29, { py: 23 * TILE - 62 });
    S('banner', 53, { py: 23 * TILE - 62 });
    S('banner', 89, { py: 24 * TILE });
    S('banner', 99, { py: 24 * TILE });
    S('banner', 121, { py: 27 * TILE - 72 });
    S('banner', 124, { py: 27 * TILE - 72 });

    // Statues
    S('statue', 50); S('statue', 56);
    S('statueBig', 117); S('statueBig', 127);

    // Altars (rest points)
    const a1 = S('altar', 4);
    a1.tips = d.altar.tips; a1.img = d.altar.img;
    this.altars.push({ x: a1.px, y: a1.py, r: 24 });
    const a2 = S('altar', 97);
    a2.tips = d.altar.tips; a2.img = d.altar.img;
    this.altars.push({ x: a2.px, y: a2.py, r: 24 });

    // The sealed gate
    // Interaction anchor sits on the wall face (x=119) where the player can
    // actually stand; the painted door itself is centred further right.
    this.door = { x: 119 * TILE + 4, y: 27 * TILE, r: 42 };
    this.decor.push({ type: 'door', px: 122.5 * TILE + 8, py: this.door.y, seed: 5 });

    // Candles
    for (const tx of [6, 11, 25, 39, 49, 57, 70, 76, 81, 112, 118]) {
      const it = S('candle', tx);
      it.tips = d.candle.tips;
      it.img = d.candle.img;
    }
    for (const tx of [88, 92, 96, 100]) {
      const it = S('candleTall', tx);
      it.tips = d.candleTall.tips;
      it.img = d.candleTall.img;
    }

    // Chandelier in the crypt
    const ch = { type: 'chandelier', px: 93.5 * TILE, py: 24 * TILE, seed: 42, tips: d.chandelier.tips, img: d.chandelier.img };
    this.decor.push(ch);

    // Gravestones, trees, rubble
    for (const tx of [13, 15, 43, 70, 73, 75, 79, 82, 111, 115]) {
      S('gravestone', tx, { v: (tx * 7) % 3 });
    }
    for (const tx of [17, 71, 77, 80, 114]) S('deadTree', tx);
    for (const tx of [20, 45, 60, 74, 113]) S('rubble', tx, { v: (tx * 3) % 2 });

    // Training effigies
    for (const tx of [36, 78, 90, 95]) {
      this.effigies.push({ x: tx * TILE + 8, y: this.groundYAt(tx) * TILE });
    }

    // Lights -----------------------------------------------------------------
    const addTips = (it, r, tint, a, emit, anchorTop = false) => {
      const h = it.img.height;
      for (const tip of it.tips) {
        this.lights.push({
          x: it.px - it.img.width / 2 + tip.x,
          y: anchorTop ? it.py + tip.y : it.py - h + tip.y,
          r, tint, a, emit: emit || 0,
          seed: it.seed + tip.x,
        });
      }
    };
    for (const it of this.decor) {
      if (it.type === 'candle') addTips(it, 34, '255,186,105', 0.10, 0.5);
      else if (it.type === 'candleTall') addTips(it, 30, '255,186,105', 0.10, 0.4);
      else if (it.type === 'altar') addTips(it, 46, '255,196,120', 0.12, 0.6);
      else if (it.type === 'chandelier') addTips(it, 66, '255,190,110', 0.12, 0.8, true);
    }
    // Sealed-gate glow
    this.lights.push({ x: 122.5 * TILE + 8, y: this.door.y - 34, r: 42, tint: '255,214,150', a: 0.07, emit: 0, seed: 9 });

    // Extra darkness pockets (screen-space rects in world coords)
    this.darkZones.push(
      { x: 87 * TILE, y: 24 * TILE, w: 14 * TILE, h: 7 * TILE, a: 0.26 },  // crypt chamber
      { x: 83 * TILE, y: 25 * TILE, w: 4 * TILE, h: 6 * TILE, a: 0.20 },   // entrance corridor
      { x: 61 * TILE, y: 28 * TILE, w: 8 * TILE, h: 4 * TILE, a: 0.22 },   // chasm
    );
  }

  // ---------------------------------------------------------- render ----

  renderStatic() {
    const x = getCtx(this.staticCanvas);
    const T = this.tiles;

    for (let ty = 0; ty < this.H; ty++) {
      for (let tx = 0; tx < this.W; tx++) {
        const v = this.get(tx, ty);
        const px = tx * TILE, py = ty * TILE;
        if (v === 3) {
          const vIdx = Math.floor(hash2(tx, ty, 11) * T.wall.length);
          x.drawImage(T.wall[vIdx], px, py);
        } else if (v === 1) {
          const above = this.get(tx, ty - 1);
          if (above !== 1) {
            const moss = hash2(tx, ty, 5) < 0.3;
            const idx = moss ? 3 + Math.floor(hash2(tx, ty, 6) * 2) : Math.floor(hash2(tx, ty, 6) * 3);
            x.drawImage(T.stoneTop[idx], px, py);
          } else {
            const idx = Math.floor(hash2(tx, ty, 6) * T.stone.length);
            x.drawImage(T.stone[idx], px, py);
          }
        } else if (v === 2) {
          x.drawImage(T.platform, px, py);
        }
      }
    }

    // Static decor (behind the actor)
    for (const it of this.decor) {
      switch (it.type) {
        case 'arch':
          x.drawImage(this.dec.arch(it.w), it.px - it.w / 2, it.py - 74);
          break;
        case 'deadTree':
          x.drawImage(this.dec.deadTree, it.px - this.dec.deadTree.width / 2, it.py - this.dec.deadTree.height);
          break;
        case 'statue':
          x.drawImage(this.dec.statue, it.px - 10, it.py - 46);
          break;
        case 'statueBig':
          x.drawImage(this.dec.statueBig, it.px - 17, it.py - 74);
          break;
        case 'pillar':
          x.drawImage(this.dec.pillar(it.h), it.px - 8, it.py - it.h);
          break;
        case 'altar':
          x.drawImage(this.dec.altar.img, it.px - 15, it.py - 24);
          break;
        case 'door':
          x.drawImage(this.dec.door, it.px - 27, it.py - 74);
          break;
        case 'chandelier':
          x.drawImage(it.img, it.px - it.img.width / 2, it.py);
          break;
        case 'gravestone':
          x.drawImage(this.dec.gravestone[it.v], it.px - 6, it.py - 13);
          break;
        case 'rubble':
          x.drawImage(this.dec.rubble[it.v], it.px - 6, it.py - 7);
          break;
        case 'candle':
        case 'candleTall':
          x.drawImage(it.img, it.px - 8, it.py - it.img.height);
          break;
        // banners & flames are animated -> drawn per frame
      }
    }
  }

  // Per-frame world-space decor (called with the camera translate applied).
  drawFront(x, time) {
    for (const it of this.decor) {
      if (it.type === 'banner') {
        drawBanner(x, this.dec.banner, it.px, it.py, time, it.seed);
      }
    }
  }

  // Candle flames + gate glow, drawn after the actor for a warm rim light.
  drawFlames(x, time, drawFlameFn) {
    for (const it of this.decor) {
      if (it.type !== 'candle' && it.type !== 'candleTall' && it.type !== 'chandelier') continue;
      const anchorTop = it.type === 'chandelier';
      for (const tip of it.tips) {
        const wx = it.px - it.img.width / 2 + tip.x;
        const wy = anchorTop ? it.py + tip.y : it.py - it.img.height + tip.y;
        drawFlameFn(x, wx, wy, time, it.seed + tip.x, 1.35);
      }
    }
  }
}
